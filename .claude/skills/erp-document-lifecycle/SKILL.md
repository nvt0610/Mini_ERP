---
name: erp-document-lifecycle
description: Quy tắc vòng đời chứng từ của Mini ERP (NestJS + Prisma) — docstatus Draft/Submitted/Cancelled, Submit/Cancel trong 1 transaction, naming series, "create from" chứng từ trước với link theo dòng, chặn cancel khi còn chứng từ sau, tính per_received/per_delivered/per_billed và status. Dùng khi tạo hoặc sửa bất kỳ module chứng từ nào (PO, PR, PINV, SO, DN, SINV, PE, Stock Entry), khi viết service submit/cancel, hoặc khi review/test các luồng đó.
---

# ERP Document Lifecycle (Mini ERP)

Nguồn sự thật nghiệp vụ: `docs/MiniERP_Overview.md` (mục 3, 5.2, 5.5–5.7) và `docs/MiniERP_Schema.md`. Đọc lại hai file đó nếu quy tắc dưới đây chưa đủ. Tên DocType/field giữ theo ERPNext — không tự đặt tên mới.

Phần ghi sổ kho (SLE, Bin, Moving Average, lock, chặn tồn âm) **không** nằm ở skill này — chứng từ chỉ gọi `StockLedgerService` trong cùng transaction.

## 1. Bất biến (không được vi phạm)

1. `docstatus`: `0` Draft → `1` Submitted → `2` Cancelled. Không có chuyển nào khác (không 2→0, không 1→0, không Amend).
2. **Draft**: sửa/xoá tự do, **không** tác động kho, tiền, hay chứng từ nguồn.
3. **Submit**: khoá chứng từ + chạy toàn bộ nghiệp vụ trong **một** `prisma.$transaction`. Lỗi ở bất kỳ bước nào → rollback hết, chứng từ vẫn là Draft.
4. **Cancel**: không xoá gì. Đảo ngược đúng những gì Submit đã làm, trong **một** transaction cùng với `docstatus = 2`.
5. Chứng từ đã Submitted/Cancelled: mọi PATCH/DELETE → `409 Conflict`. Chỉ được đổi các field hệ thống tính (`status`, `per_*`, `outstanding_amount`, `*_qty` trên dòng) bởi chính service nghiệp vụ.
6. Master data đã có giao dịch → chỉ `disabled = true`, không xoá.
7. Mọi bảng có `created_by/updated_by/created_at/updated_at`; thời gian UTC, khoá chính UUID.

## 2. Naming series

- Prefix: `PO- PR- PINV- SO- DN- SINV- PE- STE-`. Bảng `naming_series(prefix PK, current int)`.
- Cấp số **khi tạo Draft** (giống ERPNext) — `name` unique, không tái sử dụng kể cả khi Draft bị xoá (chấp nhận nhảy số).
- Cấp số bằng một câu lệnh nguyên tử trong transaction đang tạo chứng từ (row lock ngầm, an toàn đồng thời):

```ts
const [{ current }] = await tx.$queryRaw<{ current: number }[]>`
  INSERT INTO naming_series (prefix, current) VALUES (${prefix}, 1)
  ON CONFLICT (prefix) DO UPDATE SET current = naming_series.current + 1
  RETURNING current`;
const name = `${prefix}${String(current).padStart(4, '0')}`; // PO-0001
```

Không đọc `MAX(name)` rồi +1; không cấp số ngoài transaction.

## 3. Khuôn service Submit / Cancel

Mỗi DocType có service theo cùng khung. Giữ transaction ngắn: validate dữ liệu tĩnh trước, trong transaction chỉ lock + ghi.

```ts
async submit(id: string, user: AuthUser) {
  return this.prisma.$transaction(async (tx) => {
    // 1. Lock header để 2 request submit/cancel cùng lúc không chạy chồng
    const doc = await this.lockHeader(tx, id); // SELECT ... FOR UPDATE
    if (doc.docstatus !== 0) throw new ConflictException('Chỉ submit được chứng từ Draft');

    // 2. Validate trong transaction (dữ liệu có thể đã đổi): qty > 0, item/kho không disabled,
    //    không vượt số còn lại của dòng nguồn (xem mục 4), v.v.
    await this.validateForSubmit(tx, doc);

    // 3. Tác động nghiệp vụ — tuỳ DocType:
    //    PR/DN/Stock Entry → stockLedger.post(tx, ...)
    //    PR/DN/PINV/SINV   → cập nhật *_qty dòng nguồn + per_* + status chứng từ nguồn
    //    PINV/SINV         → outstanding_amount = grand_total, status = Unpaid
    //    PE                → giảm outstanding_amount hoá đơn
    await this.applyEffects(tx, doc, +1);

    // 4. Khoá chứng từ
    return tx.purchaseReceipt.update({
      where: { id },
      data: { docstatus: 1, status: this.computeStatus(doc), updated_by: user.id },
    });
  });
  // 5. Sau commit mới phát event (BullMQ: STOCK_LOW, notification...). Không enqueue trong transaction.
}

async cancel(id: string, user: AuthUser) {
  return this.prisma.$transaction(async (tx) => {
    const doc = await this.lockHeader(tx, id);
    if (doc.docstatus !== 1) throw new ConflictException('Chỉ cancel được chứng từ đã Submit');
    await this.assertNoLinkedSubmittedDocs(tx, doc); // mục 5
    await this.applyEffects(tx, doc, -1);           // đảo ngược đúng phần submit đã làm
    return tx.purchaseReceipt.update({
      where: { id },
      data: { docstatus: 2, status: 'Cancelled', updated_by: user.id },
    });
  });
}
```

Quy tắc khi viết:
- `applyEffects(tx, doc, sign)` dùng chung cho submit (+1) và cancel (−1) để hai chiều luôn đối xứng. Riêng sổ kho thì cancel đi qua `stockLedger.cancel(...)` (đánh `is_cancelled` + ghi SLE đảo ngược), không tự cộng trừ Bin.
- Lock theo **thứ tự cố định** để tránh deadlock: header chứng từ → header chứng từ nguồn (sắp theo id) → Bin (sắp theo `item_id, warehouse_id`).
- Prisma không có `FOR UPDATE` → dùng `tx.$queryRaw` cho bước lock, phần còn lại dùng client typed.
- Không gọi HTTP, không enqueue job, không gửi notification bên trong transaction.
- Dùng `Prisma.Decimal` cho qty/rate/amount; không dùng `number` cho tiền.

## 4. "Create from" và link theo dòng

Luồng (Overview 5.5, 5.6): `PO → PR → PINV`, `SO → DN → SINV`, `PR/DN → return`, `PINV/SINV → PE`. SO **luôn** đi qua DN (không có Update Stock trên invoice).

- Endpoint kiểu `POST /purchase-receipts/from-purchase-order/:poId` trả về **Draft mới** (không submit). Copy header (supplier/customer) và dòng hàng. Nguồn phải `docstatus = 1`.
- Link theo dòng (Schema "Ghi chú thiết kế"):
  - PR/DN item → `purchase_order_item_id` / `sales_order_item_id`.
  - PINV/SINV tạo **từ PR/DN**; dòng hoá đơn giữ **cả hai** link: `purchase_receipt_item_id` + `purchase_order_item_id` (bán: `delivery_note_item_id` + `sales_order_item_id`). PR/DN không qua PO/SO vẫn lên hoá đơn được (link PO/SO = null).
  - Return → `return_against_item_id` (dòng gốc), header `return_against`.
- `qty` mặc định = phần còn lại của dòng nguồn; bỏ dòng có phần còn lại = 0:
  - PO→PR: `qty - received_qty`; SO→DN: `qty - delivered_qty`.
  - PR→PINV, DN→SINV: `qty - Σ qty các dòng hoá đơn submitted link dòng đó` (dòng PR/DN **không có** cột `billed_qty` trong schema → tính bằng query).
  - Return: `qty - returned_qty`, ghi qty âm trên chứng từ return.
- Khi **submit** chứng từ sau, trong transaction, cộng vào dòng nguồn và chặn vượt `qty`:
  - PR/DN → `received_qty` / `delivered_qty` của dòng PO/SO.
  - PINV/SINV → `billed_qty` của dòng PO/SO (nếu có link) + kiểm tra không vượt số còn lại của dòng PR/DN.
  - Return → `returned_qty` của dòng PR/DN gốc, **và** trừ `received_qty`/`delivered_qty` của dòng PO/SO (dòng return giữ `*_order_item_id` của dòng gốc, qty âm) → `per_*` và status PO/SO tính lại (Overview mục 9, quyết định 3).
  - Đây mới là kiểm tra thật; lúc create-from chỉ là gợi ý.
- Khi **cancel**: trừ lại đúng lượng đó.
- Return: `is_return = true`, `rate` copy từ dòng gốc (không cho sửa). Giá trị **kho** của return do `stock-ledger` quyết định: PR return xuất theo rate PR gốc; DN return nhập lại theo **giá vốn lúc xuất** (SLE gốc), không theo giá bán trên dòng.

## 5. Chặn cancel khi còn chứng từ sau

Cancel bị từ chối (`409`, nêu tên chứng từ đang chặn) nếu còn chứng từ **Submitted** link vào:

| Hủy | Bị chặn bởi |
|---|---|
| PO / SO | PR / DN hoặc PINV / SINV có dòng link dòng PO/SO |
| PR / DN | PINV / SINV link dòng PR/DN; PR/DN return có `return_against` = nó |
| PINV / SINV | Payment Entry submitted trỏ vào hoá đơn |

Draft link vào không chặn (nhưng nên báo để user xoá).

## 6. per_* và status

- `per_received = Σ min(received_qty, qty) / Σ qty × 100` (tương tự `per_delivered`, `per_billed`). Tính lại từ dòng mỗi lần thay đổi, không cộng dồn phần trăm.
- Status PO (theo ERPNext, Overview mục 9): `Draft` → `To Receive and Bill` → `To Bill` / `To Receive` → `Completed`; `Cancelled`. SO: `To Deliver and Bill` / `To Bill` / `To Deliver` / `Completed`. Return làm `per_*` giảm thì status lùi lại tương ứng.
- Hoá đơn: `Unpaid` → `Partly Paid` → `Paid`; `Overdue` khi `due_date < today` và `outstanding_amount > 0` (job BullMQ hằng ngày). Payment làm sau (Overview 5.7): khi chưa có PE, hoá đơn dừng ở Unpaid/Overdue.
- Payment Entry: lock dòng hoá đơn (`FOR UPDATE`) rồi kiểm tra `paid_amount ≤ outstanding_amount`; submit trừ, cancel cộng lại `outstanding_amount` và tính lại status. `party_*`, `reference_*` là polymorphic → validate khớp loại (Receive ↔ Customer ↔ Sales Invoice, Pay ↔ Supplier ↔ Purchase Invoice).
- `amount = qty × rate`, `grand_total = Σ amount` — server tính lại mỗi lần lưu Draft, không nhận từ client.
- Status là trường **dẫn xuất**: viết một hàm thuần `computeStatus(doc)` và unit test nó riêng.

## 7. Phân quyền

Ma trận quyền chính thức: `docs/MiniERP_Roles.md` (mục 4). Tóm tắt: Buying (PO, PR, PINV) → PURCHASE, Selling (SO, DN, SINV) → SALES, Stock Entry → STOCK, ADMIN được tất cả; 1 user có thể nhiều role, quyền là hợp các role. Submit/Cancel dùng cùng role với tạo chứng từ. Payment Entry: Pay cần PURCHASE, Receive cần SALES (kiểm tra trong service).

## 8. Checklist test bắt buộc cho mỗi DocType

Unit (Jest) và e2e (Supertest, DB thật trong Docker — không mock Prisma cho các case transaction):

- [ ] Tạo Draft cấp đúng `name` theo prefix; 2 request song song không trùng số.
- [ ] Sửa/xoá Draft được; sửa/xoá Submitted/Cancelled → 409.
- [ ] Submit 2 lần / Cancel Draft / Cancel 2 lần → 409.
- [ ] Submit lỗi giữa chừng (vd. tồn âm ở dòng thứ 2) → không có gì được ghi (SLE, Bin, dòng nguồn, docstatus vẫn 0).
- [ ] Submit rồi Cancel → mọi số liệu (Bin, `*_qty`, `per_*`, `outstanding_amount`) về đúng trạng thái trước submit.
- [ ] Create-from: qty mặc định = phần còn lại; submit vượt phần còn lại → bị chặn.
- [ ] Cancel chứng từ nguồn khi còn chứng từ sau submitted → 409 kèm tên chứng từ chặn.
- [ ] Return: không trả quá `qty - returned_qty`; rate theo dòng gốc.
- [ ] `computeStatus` cho mọi tổ hợp `per_*`.

## 9. Khi không chắc

Tra ERPNext trước khi tự nghĩ: docs.frappe.io/erpnext/{purchase-order, purchase-receipt, sales-order, delivery-note, payment-entry, stock-entry}; source `erpnext/controllers/status_updater.py` (per_* và status), `erpnext/controllers/stock_controller.py`. Nếu ERPNext khác với bản tinh gọn ở mục 4 của Overview thì theo Overview.

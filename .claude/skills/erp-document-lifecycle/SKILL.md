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
  - PR→PINV, DN→SINV: `qty - billed_qty` của dòng PR/DN.
  - Return: `qty - returned_qty`, ghi qty âm trên chứng từ return.
- Ngữ nghĩa số lượng dòng PO/SO (Overview mục 9, quyết định 3): `received_qty`/`delivered_qty` là số **ròng** (return trừ đi), `returned_qty` là tổng đã trả (chỉ tăng). Số gộp = ròng + `returned_qty`, chỉ tính khi đọc.
- Khi **submit** chứng từ sau, trong transaction, cập nhật dòng nguồn và chặn vượt:
  - PR/DN → `received_qty` / `delivered_qty` của dòng PO/SO += qty; chặn nếu số ròng > `qty` đặt.
  - PINV/SINV → `billed_qty` dòng PR/DN += qty (chặn > `qty` dòng PR/DN) và `billed_qty` dòng PO/SO += qty (nếu có link) → `per_billed` của cả PR/DN và PO/SO.
  - Return → dòng PR/DN gốc `returned_qty += |qty|` (chặn > `qty - returned_qty`) → `per_returned`, status PR/DN gốc; dòng PO/SO `received_qty`/`delivered_qty −= |qty|` và `returned_qty += |qty|` → `per_*`, status PO/SO. **Không** đụng `billed_qty` hay hoá đơn.
  - Đây mới là kiểm tra thật; lúc create-from chỉ là gợi ý.
- Khi **cancel**: đảo ngược đúng lượng đó. Cancel return bị chặn nếu sau khi đảo số ròng trên PO/SO vượt `qty` (đã nhận/giao bù rồi).
- Trả để giao bù → lập PR/DN mới như thường. Trả để hoàn tiền / không giao tiếp → **Close** PO/SO (mục 6). Hoàn tiền trên hoá đơn cần Credit/Debit Note — ngoài phạm vi.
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

- `per_received = Σ min(received_qty, qty) / Σ qty × 100` (dùng số ròng; tương tự `per_delivered`, `per_billed`). PR/DN: `per_billed = Σ billed_qty / Σ qty`, `per_returned = Σ returned_qty / Σ qty`. Tính lại từ dòng mỗi lần thay đổi, không cộng dồn phần trăm.
- `docstatus` là nguồn sự thật vòng đời; `status` là tiến độ, enum riêng theo nhóm, chỉ `computeStatus()` được ghi. `Draft` ⇔ `docstatus = 0`, `Cancelled` ⇔ `docstatus = 2` — DB có CHECK, ghi sai là lỗi. Stock Entry, Payment Entry không có `status`.
- Giá trị status/loại chứng từ là chữ ERPNext ("To Bill", "Material Receipt"), lấy từ `src/common/erp-enums.ts` — không viết chuỗi tay.
- `posting_date` không nhận từ client: lưu Draft = `businessToday()`, submit đặt lại = `businessToday()` (`src/common/time.ts`, theo `APP_TIMEZONE`).
- Status PO (`purchase_order_status`): `Draft` → `To Receive and Bill` → `To Bill` / `To Receive` → `Completed`; `Closed`; `Cancelled`. SO (`sales_order_status`): `To Deliver and Bill` / `To Bill` / `To Deliver` / `Completed` / `Closed`. Return làm `per_*` giảm thì status lùi lại.
- **Close / Reopen** PO/SO: hành động riêng, chỉ khi `docstatus = 1` và chưa `Completed`; `Closed` chặn tạo PR/DN/hoá đơn mới từ đơn đó. Reopen → `computeStatus()` lại.
- PR/DN (`stock_doc_status`, dùng chung): chứng từ return → `Return`; chứng từ thường → `Return Issued` nếu `per_returned = 100`, ngược lại `Completed` nếu `per_billed = 100`, còn lại `To Bill`.
- Hoá đơn (`invoice_status`), ưu tiên: `Paid` (outstanding = 0) > `Overdue` (outstanding > 0 và `due_date < today`, job BullMQ hằng ngày) > `Partly Paid` > `Unpaid`. Payment làm sau (Overview 5.7): khi chưa có PE, hoá đơn dừng ở Unpaid/Overdue.
- Payment Entry: lock dòng hoá đơn (`FOR UPDATE`) rồi kiểm tra `paid_amount ≤ outstanding_amount`; submit trừ, cancel cộng lại `outstanding_amount` và tính lại status. `payment_type`, `party_type`, `party_id` **không nhận từ client** — suy từ hoá đơn (Sales Invoice → Receive/Customer, Purchase Invoice → Pay/Supplier), xem `src/modules/payment/invoice-ref.ts`. Lock phiếu trước, hoá đơn sau.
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

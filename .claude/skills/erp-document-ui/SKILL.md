---
name: erp-document-ui
description: Cách làm màn hình chứng từ trên frontend Mini ERP — danh sách + form/chi tiết dùng chung cho Purchase Order, Purchase Receipt, Purchase Invoice, Sales Order, Delivery Note, Sales Invoice, Payment Entry, Stock Entry; badge docstatus/status theo ERPNext; nút Lưu/Xoá/Submit/Cancel/Close/Reopen/Tạo tiếp/Trả hàng hiện theo trạng thái + role; bảng dòng hàng; khối liên kết chứng từ; phiếu trả hàng; thu/chi từ hoá đơn. Dùng khi tạo hoặc sửa bất kỳ trang chứng từ nào trong `frontend/`.
---

# Document UI (Mini ERP)

> Quy ước chung (API client, lỗi, Decimal, role) ở `erp-frontend-conventions`. Nghiệp vụ backend ở `erp-document-lifecycle`, `stock-ledger`. Tên status lấy từ `docs/MiniERP_Overview.md` mục 9 (quyết định 5).

## 1. Một bộ component cho mọi chứng từ

Viết **một lần**, cấu hình theo DocType (`modules/<x>/config.ts`):

```ts
type DocConfig = {
  doctype: 'purchase-order' | 'purchase-receipt' | …;   // = path API
  label: string;                 // "Đơn mua hàng"
  party?: 'customer' | 'supplier';
  hasWarehouseOnLine: boolean;   // PO/PR/SO/DN có kho trên dòng
  hasReturn?: boolean;           // PR, DN
  createNext?: NextAction[];     // nút "Tạo tiếp" (mục 4)
  closable?: boolean;            // PO, SO
  writeRole: Role; readRoles: Role[];
};
```

- `DocList`: bảng phân trang server · lọc `q` (số chứng từ), đối tác, `docstatus`, `status`, `is_return` (tab "Phiếu trả" cho PR/DN) · cột: số, đối tác, ngày, tổng, `StatusBadge`, `per_*` dạng thanh tiến độ (PO/SO) · nút "Tạo mới" nếu `can(write)`.
- `DocForm` (Draft) / `DocView` (Submitted, Cancelled): cùng một route `/<doctype>/:id`, chế độ theo `docstatus`. Route `/new` cho tạo mới.
- `DocToolbar`: các nút theo bảng mục 3.
- `ItemsTable`: dòng hàng (item, kho, qty, rate, amount); Draft sửa được, đã submit chỉ đọc + cột tiến độ (`received_qty`, `delivered_qty`, `billed_qty`, `returned_qty`).

## 2. Trạng thái

- `docstatus`: 0 Draft · 1 Submitted · 2 Cancelled — quyết định **sửa được hay không**.
- `status` (chữ ERPNext, dẫn xuất ở backend) — quyết định **nút nghiệp vụ nào hiện**. FE không tự tính status.

`StatusBadge` — một bảng màu duy nhất (`lib/labels.ts`), nhãn tiếng Việt:

| Nhóm | Status | Nhãn | Tông |
|---|---|---|---|
| Chung | Draft | Nháp | xám |
| | Cancelled | Đã huỷ | đỏ nhạt |
| PO / SO | To Receive and Bill / To Deliver and Bill | Chờ nhận/giao & lập HĐ | cam |
| | To Receive / To Deliver | Chờ nhận / Chờ giao | cam |
| | To Bill | Chờ lập hoá đơn | vàng |
| | Completed | Hoàn tất | xanh lá |
| | Closed | Đã đóng | xám đậm |
| PR / DN | To Bill · Completed | như trên | |
| | Return | Phiếu trả | tím |
| | Return Issued | Đã trả hàng | tím nhạt |
| Hoá đơn | Unpaid | Chưa thanh toán | cam |
| | Partly Paid | Trả một phần | vàng |
| | Paid | Đã thanh toán | xanh lá |
| | Overdue | Quá hạn | đỏ |

## 3. Nút theo trạng thái

Chỉ hiện khi `can(user, doctype, 'write')`. Backend vẫn là người quyết định cuối: nếu nút hiện mà backend trả 409, hiện message và refetch.

| Nút | Hiện khi | API |
|---|---|---|
| Lưu | docstatus 0 | `PUT /<doc>/:id` (tạo: `POST /<doc>`) |
| Xoá | docstatus 0 | `DELETE /<doc>/:id` — hỏi xác nhận; số chứng từ bị nhảy, không tái dùng |
| Submit | docstatus 0, đã lưu, không có thay đổi chưa lưu | `POST /<doc>/:id/submit` — hỏi xác nhận, nói rõ tác động (vd. "nhập kho 3 mặt hàng") |
| Cancel | docstatus 1 | `POST /<doc>/:id/cancel` — hỏi xác nhận; 409 khi còn chứng từ sau → hiện message (nó nêu chứng từ chặn) |
| Close | PO/SO, docstatus 1, status ∉ {Completed, Closed} | `POST /:id/close` |
| Reopen | PO/SO, status = Closed | `POST /:id/reopen` |

Sau mọi thao tác: invalidate detail + list của doctype và doctype liên quan, toast thành công.

## 4. "Tạo tiếp" (create from)

Backend tạo **Draft** chứng từ sau, copy phần còn lại, rồi FE điều hướng tới form Draft đó để người dùng chỉnh qty và Submit.

| Từ | Nút | Hiện khi | API |
|---|---|---|---|
| PO | Tạo phiếu nhập | status ∈ {To Receive and Bill, To Receive} | `POST /purchase-receipts/from-purchase-order/:poId` |
| PR (không phải phiếu trả) | Tạo hoá đơn mua | status = To Bill | `POST /purchase-invoices/from-purchase-receipt/:prId` |
| PR (không phải phiếu trả) | Trả hàng | docstatus 1, status ≠ Return Issued | `POST /purchase-receipts/:id/make-return` |
| PINV | Tạo phiếu chi | status ∈ {Unpaid, Partly Paid, Overdue} | mở form PE với `reference_id` = id hoá đơn |
| SO | Tạo phiếu xuất | status ∈ {To Deliver and Bill, To Deliver} | `POST /delivery-notes/from-sales-order/:soId` |
| DN (không phải phiếu trả) | Tạo hoá đơn bán | status = To Bill | `POST /sales-invoices/from-delivery-note/:dnId` |
| DN (không phải phiếu trả) | Trả hàng | docstatus 1, status ≠ Return Issued | `POST /delivery-notes/:id/make-return` |
| SINV | Tạo phiếu thu | như PINV | form PE |

Luồng luôn đi qua kho: không có PO → PINV hay SO → SINV trực tiếp.

## 5. Form từng loại

- **PO / SO**: chọn đối tác (`LinkSelect` tìm theo `q`), ngày dự kiến (`schedule_date` / `delivery_date`), dòng: item, kho, qty, rate (mặc định `standard_buying_rate` / `standard_selling_rate` của item, sửa được).
- **PR / DN**: thường tạo từ PO/SO; dòng giữ `purchase_order_item_id` / `sales_order_item_id` — **không cho đổi item** trên dòng đã link, chỉ đổi qty/kho. DN: hiện tồn hiện có của item tại kho (`GET /stock/balance?item_id&warehouse_id`) cạnh ô qty, cảnh báo nếu vượt (backend vẫn chặn khi submit).
- **Phiếu trả (is_return)**: qty hiện số dương cho dễ đọc nhưng ghi rõ "trả lại"; link về phiếu gốc (`return_against_doc.name`). Không có nút Tạo tiếp.
- **PINV / SINV**: tạo từ PR/DN; `due_date` tuỳ chọn; hiện `outstanding_amount` nổi bật; khối "Thanh toán" = `GET /payment-entries?reference_id=<id>`.
- **Payment Entry**: chọn hoá đơn (hoặc mở sẵn từ hoá đơn), phương thức (`modes-of-payment`), số tiền (trống = trả hết, gợi ý = `outstanding_amount`), `reference_no`. **Không** có ô payment_type/đối tác — hiện chỉ đọc, lấy từ hoá đơn.
- **Stock Entry**: chọn `stock_entry_type` trước (Material Receipt / Material Issue / Material Transfer) → ẩn/hiện kho xuất (`s_warehouse_id`) / kho nhập (`t_warehouse_id`); `basic_rate` chỉ cho Receipt (trống = giá mua chuẩn).

## 6. Khối "Liên kết"

Trên trang chi tiết, dưới bảng dòng: `GET /<doc>/:id/connections` → 4 nhóm `sources` (chứng từ nguồn), `targets` (chứng từ sau), `returns` (phiếu trả), `payments` (phiếu thu/chi). Mỗi mục `{ doctype, id, name, docstatus, status, is_return?, payment_type? }` → hiện số + `StatusBadge`, bấm mở theo `doctype`. Backend đã lọc theo quyền (STOCK không thấy hoá đơn) — FE không lọc lại. Invalidate cùng lúc với detail sau submit/cancel.

Trên dòng hàng: `purchase_order_item.parent.name`, `purchase_receipt_item.parent.name`, `sales_order_item.parent.name`, `delivery_note_item.parent.name` → hiện "từ PO-0001" (link).

## 7. Kiểm tra trước khi xong một màn chứng từ

- [ ] Draft sửa/lưu/xoá được; Submitted/Cancelled chỉ đọc.
- [ ] Mỗi nút đúng bảng mục 3–4 và ẩn với role không có quyền ghi (STOCK xem PO/PR/SO/DN nhưng không thấy nút).
- [ ] Lỗi 400 nhiều dòng hiện đủ; 409 hiện message rồi refetch.
- [ ] Tiền/qty không qua `parseFloat`; ngày theo giờ VN.
- [ ] Sau submit/cancel, danh sách và chứng từ liên quan, tồn kho, công nợ được làm mới.
- [ ] Có e2e Playwright cho luồng chính của màn đó.

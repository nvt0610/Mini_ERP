# Mini ERP – Flow MVP (theo ERPNext)

> Nguồn chính: https://docs.frappe.io/erpnext — tên DocType/field giữ nguyên tiếng Anh như ERPNext.
> Phạm vi: MVP cá nhân, chỉ flow chính, căn bản nhưng chặt chẽ. Bỏ qua: thuế, đa tiền tệ, serial/batch, sổ cái kế toán (GL), Quotation, Material Request.

## Tổng hợp: 10 module

| # | Module | DocType chính |
|---|---|---|
| 1 | Auth | User, Role |
| 2 | Document Core | `docstatus`, naming series, Amend, audit |
| 3 | Master Data | Item, Item Group, UOM, Warehouse, Customer, Supplier, Price List, Item Price |
| 4 | Stock | Stock Ledger Entry, Bin, Stock Entry, Stock Reconciliation |
| 5 | Buying | Purchase Order, Purchase Receipt, Purchase Invoice |
| 6 | Selling | Sales Order, Delivery Note, Sales Invoice |
| 7 | Payment | Payment Entry |
| 8 | Background Jobs | BullMQ: cảnh báo tồn, export |
| 9 | Notification | In-app (WebSocket), email |
| 10 | Reports | Stock Balance, Stock Ledger, Sales Register, Accounts Receivable/Payable |

Thứ tự làm: `1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10`

---

## 1. Auth
- Login JWT + refresh token. Role: Administrator, Stock User, Sales User, Purchase User, Accounts User.
- Guard kiểm tra quyền theo DocType + action (read / create / submit / cancel) – bảng `role_permission` kiểu Role Permission Manager.
- **Role Profile:** gom nhiều role thành 1 mẫu (vd. "Sales Supervisor" = Sales User + Sales Manager) → gán cho user 1 lần.

## 2. Document Core (dùng cho mọi chứng từ)
- `docstatus`: **0 Draft → 1 Submitted → 2 Cancelled**.
- Draft: sửa/xoá được, chưa ảnh hưởng gì.
- Submit: khoá chứng từ, chạy nghiệp vụ trong 1 transaction.
- Cancel: không xoá, đảo ngược tác động. Không cho cancel nếu chứng từ sau còn link tới (vd. PR đã có Purchase Invoice).
- Amend: từ bản Cancelled tạo bản Draft mới (`PO-0001-1`).
- Naming series: `PO-`, `PR-`, `PINV-`, `SO-`, `DN-`, `SINV-`, `PE-`, `STE-`.
- Tạo chứng từ sau **từ** chứng từ trước ("Create" trong ERPNext) → copy dòng hàng + giữ link nguồn.

## 3. Master Data
- **Item:** `item_code`, `item_name`, `item_group`, `stock_uom`, `is_stock_item`, mức tồn tối thiểu. Có bảng quy đổi UOM (1 Box = 10 Nos).
- **Warehouse**, **Customer**, **Supplier**.
- **Price List** (Selling / Buying) + **Item Price** (item, price_list, rate) → tự điền giá khi tạo chứng từ.
- Đã có giao dịch thì chỉ disable, không xoá.

## 4. Stock
- Chỉ các chứng từ sau làm đổi tồn: **Purchase Receipt, Delivery Note, Stock Entry, Stock Reconciliation**.
- Khi submit:
  1. Quy đổi về `stock_uom`.
  2. Lock `Bin` (item + warehouse); xuất thì chặn tồn âm.
  3. Tính giá vốn **Moving Average** (FIFO để sau).
  4. Ghi **Stock Ledger Entry** (`actual_qty` +/−, `valuation_rate`, `voucher_type`, `voucher_no`).
  5. Cập nhật **Bin** (`actual_qty`, `stock_value`).
- Khi cancel: đánh dấu SLE gốc `is_cancelled = 1` + ghi SLE đảo ngược, cập nhật Bin – **cùng transaction** với việc đổi `docstatus = 2` (tránh lỗi "chứng từ đã huỷ mà SLE còn hiệu lực").
- Có job kiểm tra: chứng từ Cancelled mà SLE vẫn active → báo lỗi + tính lại Bin.
- **Stock Entry** (`stock_entry_type`):
  - Material Receipt: nhập không qua mua → Target Warehouse.
  - Material Issue: xuất dùng/huỷ → Source Warehouse.
  - Material Transfer: Source → Target.
- **Stock Reconciliation:** nhập tồn đầu kỳ (Opening Stock) và kiểm kê (đặt lại qty + valuation_rate).

## 5. Buying (Procure to Pay)
```
Purchase Order → Purchase Receipt → Purchase Invoice → Payment Entry (Pay)
```
| Chứng từ | Tác động kho | Tác động tiền |
|---|---|---|
| Purchase Order | Không | Không – chỉ là cam kết mua |
| Purchase Receipt | Nhập kho | Không |
| Purchase Invoice | Không | Tạo công nợ phải trả (`outstanding_amount`) |
| Payment Entry | Không | Giảm công nợ phải trả |

- PO theo dõi `per_received`, `per_billed` → đủ 100% cả hai thì Completed.
- **Purchase Return:** tạo từ PR gốc đã submit → `is_return = 1`, `return_against = PR`, qty âm, giá theo PR gốc → xuất kho trả NCC. Không trả quá số đã nhận.
- **Debit Note:** nếu NCC đã xuất hoá đơn → tạo từ Purchase Invoice (`is_return = 1`) → giảm công nợ phải trả.

## 6. Selling (Order to Cash)
```
Sales Order → Delivery Note → Sales Invoice → Payment Entry (Receive)
```
| Chứng từ | Tác động kho | Tác động tiền |
|---|---|---|
| Sales Order | Không | Không – xác nhận đơn |
| Delivery Note | Xuất kho (chặn tồn âm) | Không |
| Sales Invoice | Không | Doanh thu + công nợ phải thu (`outstanding_amount`) |
| Payment Entry | Không | Giảm công nợ phải thu |

- SO theo dõi `per_delivered`, `per_billed` → đủ cả hai thì Completed.
- MVP: luôn đi qua Delivery Note (ERPNext cho bỏ qua bằng "Update Stock" trên Invoice – để sau).
- **Sales Return:** Delivery Note `is_return = 1`, `return_against = DN gốc`, qty âm → nhập lại kho.
- **Credit Note:** Sales Invoice `is_return = 1`, `return_against = SINV gốc` → giảm công nợ phải thu / hoàn tiền.

## 7. Payment
- **Payment Entry**, `payment_type`: **Receive** (khách trả) / **Pay** (trả NCC). (Internal Transfer để sau.)
- Chọn party (Customer/Supplier), `paid_amount`, `mode_of_payment` (Cash / Bank Transfer).
- Bảng `references`: phân bổ tiền vào 1 hoặc nhiều invoice, không vượt `outstanding_amount`. Phần thừa = `unallocated_amount` (tiền trả trước).
- Submit → giảm `outstanding_amount` → cập nhật trạng thái invoice: **Unpaid → Partly Paid → Paid**, quá `due_date` → **Overdue**; invoice trả hàng → **Return**.
- Cancel → cộng lại `outstanding_amount`.

## 8. Background Jobs (BullMQ)
- Sau khi Bin đổi: tồn < mức tối thiểu → phát event cảnh báo.
- Hằng ngày: đánh dấu invoice Overdue.
- **Prepared Report:** báo cáo nặng chạy nền → trạng thái Queued → Completed/Error → lưu kết quả → user mở xem (kèm export Excel/PDF).

## 9. Notification
- Module nghiệp vụ phát event sau commit (`doc.submitted`, `doc.cancelled`, `stock.low`, `invoice.overdue`, `report.ready`) → queue → worker.
- **Document Follow:** user tự động follow chứng từ khi tạo / sửa / được assign; có thể follow/unfollow tay → nhận thông báo khi chứng từ đó đổi.
- In-app: lưu bảng `notification` + đẩy WebSocket; đếm chưa đọc cache Redis.
- Email: chỉ sự kiện quan trọng (Overdue). User bật/tắt từng loại.

## 10. Reports (đặt tên theo ERPNext)
- **Stock Balance:** tồn + giá trị theo item/warehouse (từ Bin).
- **Stock Ledger:** lịch sử nhập/xuất từng item (từ SLE).
- **Sales Register / Purchase Register:** danh sách hoá đơn.
- **Accounts Receivable / Accounts Payable:** công nợ + tuổi nợ (0–30, 31–60, >60).

---

## Flow tổng
```
Master Data (+ Stock Reconciliation tồn đầu kỳ)
 ├─ PO → PR (kho +) → PINV (phải trả +) → PE Pay (phải trả −)
 │        ↺ PR return (kho −)   ↺ Debit Note (phải trả −)
 ├─ SO → DN (kho −) → SINV (phải thu +) → PE Receive (phải thu −)
 │        ↺ DN return (kho +)   ↺ Credit Note (phải thu −)
 ├─ Stock Entry: Receipt / Issue / Transfer
 └─ Event → Jobs / Notification → Reports
```

## Để sau MVP
Update Stock trên Invoice, Quotation, Material Request, FIFO, GL/Chart of Accounts, thuế, duyệt chứng từ (Workflow), Payment Order / Payment Request (chạy thanh toán hàng loạt – docs nói doanh nghiệp nhỏ không cần), SaaS (`company`), Power BI.

## Tài liệu tham khảo
- Purchase Order: https://docs.frappe.io/erpnext/purchase-order
- Purchase Receipt: https://docs.frappe.io/erpnext/purchase-receipt
- Purchase Invoice: https://docs.frappe.io/erpnext/purchase-invoice
- Purchase Return: https://docs.frappe.io/erpnext/purchase-return
- Sales Order: https://docs.frappe.io/erpnext/sales-order
- Delivery Note: https://docs.frappe.io/erpnext/delivery-note
- Sales Invoice: https://docs.frappe.io/erpnext/sales-invoice
- Sales Return: https://docs.frappe.io/erpnext/sales-return
- Payment Entry: https://docs.frappe.io/erpnext/payment-entry
- Stock Entry: https://docs.frappe.io/erpnext/stock-entry
- Stock Reconciliation: https://docs.frappe.io/erpnext/stock-reconciliation
- Price List: https://docs.frappe.io/erpnext/price-lists
- Role & Role Profile: https://docs.frappe.io/erpnext/role-and-role-profile
- SLE của chứng từ đã huỷ: https://docs.frappe.io/erpnext/stock-ledger-entries-of-cancelled-vouchers
- Prepared Report: https://docs.frappe.io/erpnext/prepared-report
- Document Follow: https://docs.frappe.io/erpnext/document-follow
- Payment Order (để sau): https://docs.frappe.io/erpnext/payment-order

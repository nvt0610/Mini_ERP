# Mini ERP – So sánh phạm vi: Bản đầy đủ vs Bản tinh gọn

> Bản đầy đủ = `MiniERP_Flow.md` + `MiniERP_Schema.md` (~40 bảng).
> Bản tinh gọn = đề xuất cho project cá nhân (~20 bảng, 6–8 tuần).

## Tổng quan

| | Bản đầy đủ | Bản tinh gọn |
|---|---|---|
| Số bảng | ~40 | ~20 |
| Thời gian ước tính | 4–6 tháng | 6–8 tuần |
| Cốt lõi ERP | Có | **Có (giữ nguyên)** |
| Rủi ro bỏ dở | Cao | Thấp |

---

## 1. GIỮ NGUYÊN – cốt lõi ERP (không được tỉa)

| Thành phần | Vì sao là cốt lõi |
|---|---|
| `docstatus` Draft → Submitted → Cancelled | Vòng đời chứng từ – tư duy nền của ERPNext/Odoo |
| Submit/Cancel trong **1 transaction** | Đảm bảo chứng từ và sổ kho luôn khớp |
| Cancel = đảo ngược, không xoá | Nguyên tắc bất biến của sổ sách |
| Naming series (`PO-0001`…) | Chứng từ có số, truy vết được |
| **Stock Ledger Entry + Bin** | Tồn = tổng sổ, không sửa tồn trực tiếp |
| Giá vốn **Moving Average** | Định giá tồn kho |
| Chặn tồn âm + lock Bin | Xử lý đồng thời – câu hỏi phỏng vấn kinh điển |
| PO → PR → PINV → Payment | Vòng Procure to Pay |
| SO → DN → SINV → Payment | Vòng Order to Cash |
| Tạo chứng từ sau **từ** chứng từ trước + link theo dòng | Theo dõi `per_received`, `per_delivered`, `per_billed` |
| `outstanding_amount` + trạng thái hoá đơn | Công nợ phải thu/phải trả |
| Trả hàng phía kho (PR/DN `is_return`, `return_against`) | Đảo ngược nghiệp vụ có kiểm soát |
| Stock Entry (Receipt / Issue / Transfer) | Nhập/xuất/chuyển kho ngoài mua bán |
| BullMQ: cảnh báo tồn thấp, đánh dấu Overdue | Job nền đúng nhu cầu ERP |
| Báo cáo: Stock Balance, Stock Ledger, Phải thu/Phải trả | Đầu ra của toàn bộ dữ liệu |

---

## 2. TINH GỌN – vẫn có, nhưng làm đơn giản

| Thành phần | Bản đầy đủ | Bản tinh gọn |
|---|---|---|
| Phân quyền | Role + Role Profile + role_permission theo DocType/action | 4 role cố định (Admin, Stock, Sales, Purchase) + decorator `@Roles()` |
| Audit | `audit_log` lưu JSON thay đổi | Chỉ `created_by`, `updated_by`, `created_at`, `updated_at` |
| Item Group, Warehouse | Dạng cây (parent/child) | Danh sách phẳng |
| Đơn vị tính | UOM + bảng quy đổi | Mỗi item 1 UOM |
| Giá | Price List + Item Price | `standard_buying_rate`, `standard_selling_rate` trên Item |
| Tồn đầu kỳ | Stock Reconciliation | Stock Entry – Material Receipt |
| Payment | 1 phiếu phân bổ nhiều hoá đơn + tiền trả trước | 1 phiếu ↔ 1 hoá đơn, cho trả nhiều lần |
| Notification | In-app + WebSocket + email + cài đặt | In-app, frontend polling |
| Báo cáo | Prepared Report chạy nền | Query trực tiếp, cache Redis nếu chậm |

---

## 3. BỎ – để sau MVP

| Thành phần | Lý do bỏ |
|---|---|
| Role Profile | Ít user, không cần mẫu role |
| Document Follow | Tính năng tiện ích, không phải lõi |
| Prepared Report | Dữ liệu nhỏ, không timeout |
| Amend | Huỷ rồi tạo mới là đủ |
| Stock Reconciliation | Thay bằng Stock Entry |
| Debit Note / Credit Note | Trả hàng chỉ xử lý phía kho |
| Phân bổ thanh toán nhiều hoá đơn, tiền trả trước | Phức tạp, ít giá trị demo |
| Email, WebSocket | Polling là đủ |
| Payment Order / Payment Request | Docs ERPNext cũng nói DN nhỏ không cần |
| FIFO, GL/kế toán, thuế, đa tiền tệ, serial/batch | Phạm vi ERP đầy đủ |
| Quotation, Material Request, Workflow duyệt | Mở rộng luồng |
| SaaS, Power BI | Đã chừa đường |

---

## 4. Bảng còn lại ở bản tinh gọn (~20)

| Nhóm | Bảng |
|---|---|
| Auth | `user`, `refresh_token`, `notification`, `naming_series` |
| Master | `item`, `item_group`, `uom`, `warehouse`, `customer`, `supplier` |
| Stock | `bin`, `stock_ledger_entry`, `stock_entry`, `stock_entry_item` |
| Buying | `purchase_order(_item)`, `purchase_receipt(_item)`, `purchase_invoice(_item)` |
| Selling | `sales_order(_item)`, `delivery_note(_item)`, `sales_invoice(_item)` |
| Payment | `payment_entry`, `mode_of_payment` |

> `user.role` là enum; `payment_entry` có `reference_doctype` + `reference_id` trỏ thẳng 1 hoá đơn.
> (Đếm theo cặp chứng từ + bảng dòng thì ~20 khối; tính rời từng bảng ~28.)

---

## 5. Lộ trình bản tinh gọn

| Tuần | Việc |
|---|---|
| 1 | Auth + Master Data + Document Core |
| 2–3 | Stock (SLE, Bin, Moving Average) + Stock Entry |
| 4 | Buying: PO → PR → PINV + Purchase Return |
| 5 | Selling: SO → DN → SINV + Sales Return |
| 6 | Payment + trạng thái hoá đơn |
| 7 | BullMQ (tồn thấp, Overdue) + Notification + báo cáo |
| 8 | Test (giá vốn, submit/cancel), CI, deploy, README |

## Kết luận
Bản tinh gọn **giữ 100% phần lõi ERP** (vòng đời chứng từ, sổ kho, 2 vòng mua–bán, công nợ). Thứ bị cắt chỉ là **phần mở rộng và tiện ích** → đủ để nói khi phỏng vấn: *"Mình tự cài lại stock ledger và vòng đời chứng từ theo ERPNext"*, và vẫn mở rộng dần lên bản đầy đủ được.

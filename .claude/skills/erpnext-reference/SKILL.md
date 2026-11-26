---
name: erpnext-reference
description: Cách tra ERPNext (docs + source frappe/erpnext) để giữ đúng tên DocType, field, status và luồng nghiệp vụ cho Mini ERP; bảng ánh xạ DocType ↔ bảng ↔ prefix ↔ file source ERPNext; và ranh giới giữa bản tinh gọn với ERPNext. Dùng khi đặt tên field/bảng/status mới, khi không chắc ERPNext xử lý một nghiệp vụ thế nào, hoặc khi cần so sánh hành vi Mini ERP với ERPNext.
---

# ERPNext Reference (Mini ERP)

Mini ERP mô phỏng lõi ERPNext để sau dễ chuyển sang ERPNext/Odoo (Overview mục 1). Quy tắc ưu tiên khi hai nguồn khác nhau:

1. `docs/MiniERP_Overview.md` + `docs/MiniERP_Schema.md` (quyết định của dự án — luôn thắng).
2. Skill `erp-document-lifecycle`, `stock-ledger`.
3. ERPNext docs / source (để đặt tên và hiểu hành vi gốc).

Thấy ERPNext làm khác docs dự án → làm theo docs dự án, và nếu khác biệt chưa có trong bảng "Tinh gọn" (Overview mục 4) thì báo cho user để bổ sung docs.

## 1. Ánh xạ DocType

| DocType (ERPNext) | Bảng | Prefix | Source ERPNext |
|---|---|---|---|
| Purchase Order | `purchase_order(_item)` | `PO-` | `erpnext/buying/doctype/purchase_order/purchase_order.py` |
| Purchase Receipt | `purchase_receipt(_item)` | `PR-` | `erpnext/stock/doctype/purchase_receipt/purchase_receipt.py` |
| Purchase Invoice | `purchase_invoice(_item)` | `PINV-` | `erpnext/accounts/doctype/purchase_invoice/purchase_invoice.py` |
| Sales Order | `sales_order(_item)` | `SO-` | `erpnext/selling/doctype/sales_order/sales_order.py` |
| Delivery Note | `delivery_note(_item)` | `DN-` | `erpnext/stock/doctype/delivery_note/delivery_note.py` |
| Sales Invoice | `sales_invoice(_item)` | `SINV-` | `erpnext/accounts/doctype/sales_invoice/sales_invoice.py` |
| Payment Entry | `payment_entry` | `PE-` | `erpnext/accounts/doctype/payment_entry/payment_entry.py` |
| Stock Entry | `stock_entry(_item)` | `STE-` | `erpnext/stock/doctype/stock_entry/stock_entry.py` |
| Stock Ledger Entry | `stock_ledger_entry` | – | `erpnext/stock/doctype/stock_ledger_entry/stock_ledger_entry.py` |
| Bin | `bin` | – | `erpnext/stock/doctype/bin/bin.py` |

Bảng dòng ERPNext tên `<DocType> Item`, có JSON định nghĩa field tại `.../doctype/<doctype>_item/<doctype>_item.json` (vd. `erpnext/buying/doctype/purchase_order_item/purchase_order_item.json`).

Logic dùng chung:
- `erpnext/stock/stock_ledger.py` — ghi SLE, tính valuation, chặn tồn âm.
- `erpnext/controllers/stock_controller.py` — chứng từ kho tạo SLE.
- `erpnext/controllers/status_updater.py` — cập nhật `received_qty/delivered_qty/billed_qty`, `per_*`, status chứng từ nguồn.
- `erpnext/controllers/sales_and_purchase_return.py` — validate return, giá trả hàng.
- `frappe/model/mapper.py` (`get_mapped_doc`) — cơ chế "create from"; các hàm `make_purchase_receipt`, `make_purchase_invoice`, `make_delivery_note`, `make_sales_invoice` nằm trong file `.py` của DocType nguồn.
- `frappe/model/naming.py` — naming series.

## 2. Cách tra

- **Docs người dùng** (luồng, ý nghĩa field): `https://docs.frappe.io/erpnext/<slug>` với slug: `purchase-order`, `purchase-receipt`, `purchase-invoice`, `purchase-return`, `sales-order`, `delivery-note`, `sales-invoice`, `sales-return`, `payment-entry`, `stock-entry`, `stock-ledger-entries-of-cancelled-vouchers`.
- **Source** (hành vi chính xác): đọc bằng GitHub CLI, không clone cả repo:
  ```bash
  gh api repos/frappe/erpnext/contents/<path> -H "Accept: application/vnd.github.raw"
  ```
  Tìm field trong JSON DocType: tải `<doctype>.json` rồi lọc `fieldname`, `fieldtype`, `options`.
- Tên field, status, enum lấy **nguyên văn** từ ERPNext (`per_received`, `outstanding_amount`, `"To Receive and Bill"`, `"Partly Paid"`, `"Material Transfer"`). Không dịch, không đổi sang camelCase.
- Ghi lại nguồn: khi một quy tắc lấy từ ERPNext mà docs dự án chưa nói, ghi comment một dòng trỏ tới file/hàm ERPNext tương ứng.

## 3. Ranh giới tinh gọn (không mang từ ERPNext sang)

Theo Overview mục 4 — những thứ ERPNext có nhưng Mini ERP **không** làm (hoặc làm đơn giản hơn):

| ERPNext | Mini ERP |
|---|---|
| Role Permission theo DocType, Role Profile | 4 role cố định `ADMIN / STOCK / SALES / PURCHASE`, 1 user nhiều role (như `Has Role`) + `@Roles()` |
| `audit_log` / Version | `created_by/updated_by/created_at/updated_at` |
| Item Group, Warehouse dạng cây | Phẳng |
| UOM conversion | 1 item 1 UOM |
| Price List + Item Price | `standard_buying_rate/standard_selling_rate` trên Item |
| Stock Reconciliation | Stock Entry – Material Receipt cho tồn đầu kỳ |
| Payment Entry ↔ nhiều hoá đơn, advance | 1 phiếu ↔ 1 hoá đơn, trả nhiều lần |
| Repost Item Valuation, backdated entry | Không repost, không posting lùi ngày |
| Prepared Report | Query trực tiếp / PostgreSQL View (+ cache Redis) |
| Notification email/WebSocket | In-app, frontend polling |

Bỏ hẳn (để sau): Amend, Document Follow, Debit/Credit Note, Update Stock trên Invoice, Payment Order/Request, FIFO, GL/kế toán, thuế, đa tiền tệ, serial/batch, Quotation, Material Request, Workflow duyệt, BOM/Work Order.

Khi đọc source ERPNext, bỏ qua các nhánh liên quan đến những phần trên (vd. `update_stock` trên invoice, `is_debit_note`, batch/serial, GL entry, `company`/currency conversion) — chỉ lấy phần lõi.

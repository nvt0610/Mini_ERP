# Mini ERP – DB Schema (bản tinh gọn)

> Quy ước chung (không vẽ lặp lại):
> - Cài đặt thật: `backend/prisma/schema.prisma` + `backend/prisma/migrations/`. Sửa schema thì sửa cả file này.
> - Mọi bảng: `id uuid PK`, `created_at`, `updated_at`, `created_by`, `updated_by` (uuid user, không FK). Ngoại lệ: `naming_series` (PK `prefix`, không audit), `user_role` (PK `(user_id, role)`, chỉ `created_at/created_by`).
> - Kiểu số: tiền `decimal(18,2)`, qty `decimal(18,3)`, rate/valuation `decimal(18,6)`, `per_*` `decimal(5,2)`; thời gian `timestamptz` (UTC), ngày chứng từ `date`.
> - Mọi chứng từ: `name` (naming series, unique), `docstatus` (0 Draft / 1 Submitted / 2 Cancelled), `posting_date`.
> - Bảng dòng (`*_item`): `parent_id`, `idx`.

## 1. Auth & hệ thống

```mermaid
erDiagram
    user ||--o{ refresh_token : "đăng nhập"
    user ||--o{ notification : "nhận"
    user ||--|{ user_role : "có"

    user {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        bool enabled
    }
    user_role {
        uuid user_id PK,FK
        string role PK
    }
    refresh_token {
        uuid id PK
        uuid user_id FK
        string token_hash
        datetime expires_at
        datetime revoked_at
    }
    notification {
        uuid id PK
        uuid user_id FK
        string kind
        string title
        string ref_doctype
        uuid ref_id
        bool is_read
    }
    naming_series {
        string prefix PK
        int current
    }
```

> Enum: `user_role.role` = ADMIN | STOCK | SALES | PURCHASE (1 user nhiều role, PK `(user_id, role)`, xem `MiniERP_Roles.md`); `notification.kind` = STOCK_LOW | INVOICE_OVERDUE | …; `naming_series.prefix` = PO- / PR- / SINV- …

> `naming_series` đứng riêng (không có quan hệ) là đúng: nó là bộ đếm dùng chung, không thuộc bảng nào.

## 2. Master Data

```mermaid
erDiagram
    item_group ||--o{ item : "phân loại"
    uom ||--o{ item : "đơn vị"

    item {
        uuid id PK
        string item_code UK
        string item_name
        uuid item_group_id FK
        uuid uom_id FK
        bool is_stock_item
        decimal min_qty
        decimal standard_buying_rate
        decimal standard_selling_rate
        bool disabled
    }
    item_group {
        uuid id PK
        string name UK
    }
    uom {
        uuid id PK
        string name UK
    }
    warehouse {
        uuid id PK
        string name UK
        bool disabled
    }
    customer {
        uuid id PK
        string customer_name
        string phone
        string email
        bool disabled
    }
    supplier {
        uuid id PK
        string supplier_name
        string phone
        string email
        bool disabled
    }
```

## 3. Stock

```mermaid
erDiagram
    item ||--o{ bin : "tồn theo kho"
    warehouse ||--o{ bin : "chứa"
    item ||--o{ stock_ledger_entry : "phát sinh"
    warehouse ||--o{ stock_ledger_entry : "phát sinh"
    stock_entry ||--|{ stock_entry_item : "gồm"

    bin {
        uuid id PK
        uuid item_id FK
        uuid warehouse_id FK
        decimal actual_qty
        decimal valuation_rate
        decimal stock_value
    }
    stock_ledger_entry {
        uuid id PK
        uuid item_id FK
        uuid warehouse_id FK
        datetime posting_datetime
        decimal actual_qty
        decimal qty_after_transaction
        decimal incoming_rate
        decimal valuation_rate
        decimal stock_value_difference
        string voucher_type
        uuid voucher_id
        uuid voucher_detail_id
        bool is_cancelled
    }
    stock_entry {
        uuid id PK
        string name UK
        string stock_entry_type
        int docstatus
    }
    stock_entry_item {
        uuid id PK
        uuid parent_id FK
        uuid item_id FK
        uuid s_warehouse_id FK
        uuid t_warehouse_id FK
        decimal qty
        decimal basic_rate
    }
```

> `stock_ledger_entry.actual_qty`: + nhập / − xuất. `stock_entry.stock_entry_type` = Material Receipt | Material Issue | Material Transfer.

> `bin` unique (`item_id`, `warehouse_id`). `voucher_type/voucher_id` trỏ PR / DN / Stock Entry (polymorphic, kiểm tra ở service).

## 4. Buying

```mermaid
erDiagram
    supplier ||--o{ purchase_order : "đặt"
    purchase_order ||--|{ purchase_order_item : "gồm"
    purchase_receipt ||--|{ purchase_receipt_item : "gồm"
    purchase_invoice ||--|{ purchase_invoice_item : "gồm"
    purchase_order_item ||--o{ purchase_receipt_item : "nhận ở"
    purchase_order_item ||--o{ purchase_invoice_item : "lên HĐ ở"
    purchase_receipt ||--o{ purchase_receipt : "trả hàng của"
    purchase_receipt_item ||--o{ purchase_receipt_item : "dòng trả của"
    purchase_receipt_item ||--o{ purchase_invoice_item : "lên HĐ ở"

    purchase_order {
        uuid id PK
        string name UK
        uuid supplier_id FK
        date schedule_date
        decimal grand_total
        decimal per_received
        decimal per_billed
        string status
        int docstatus
    }
    purchase_order_item {
        uuid id PK
        uuid parent_id FK
        uuid item_id FK
        uuid warehouse_id FK
        decimal qty
        decimal rate
        decimal amount
        decimal received_qty
        decimal billed_qty
    }
    purchase_receipt {
        uuid id PK
        string name UK
        uuid supplier_id FK
        bool is_return
        uuid return_against FK
        decimal grand_total
        string status
        int docstatus
    }
    purchase_receipt_item {
        uuid id PK
        uuid parent_id FK
        uuid item_id FK
        uuid warehouse_id FK
        decimal qty
        decimal rate
        decimal amount
        uuid purchase_order_item_id FK
        uuid return_against_item_id FK
        decimal returned_qty
    }
    purchase_invoice {
        uuid id PK
        string name UK
        uuid supplier_id FK
        date due_date
        decimal grand_total
        decimal outstanding_amount
        string status
        int docstatus
    }
    purchase_invoice_item {
        uuid id PK
        uuid parent_id FK
        uuid item_id FK
        decimal qty
        decimal rate
        decimal amount
        uuid purchase_order_item_id FK
        uuid purchase_receipt_item_id FK
    }
```

> `purchase_invoice.status` = Draft | Unpaid | Partly Paid | Paid | Overdue | Cancelled. `purchase_order.status` = Draft | To Receive and Bill | To Bill | To Receive | Completed | Cancelled. `purchase_receipt.status` là chuỗi theo ERPNext (Draft | To Bill | Completed | Return | Return Issued | Cancelled), chưa khoá enum. `purchase_receipt_item.return_against_item_id` = dòng PR gốc (khi `is_return`).

## 5. Selling

```mermaid
erDiagram
    customer ||--o{ sales_order : "đặt"
    sales_order ||--|{ sales_order_item : "gồm"
    delivery_note ||--|{ delivery_note_item : "gồm"
    sales_invoice ||--|{ sales_invoice_item : "gồm"
    sales_order_item ||--o{ delivery_note_item : "giao ở"
    sales_order_item ||--o{ sales_invoice_item : "lên HĐ ở"
    delivery_note ||--o{ delivery_note : "trả hàng của"
    delivery_note_item ||--o{ delivery_note_item : "dòng trả của"
    delivery_note_item ||--o{ sales_invoice_item : "lên HĐ ở"

    sales_order {
        uuid id PK
        string name UK
        uuid customer_id FK
        date delivery_date
        decimal grand_total
        decimal per_delivered
        decimal per_billed
        string status
        int docstatus
    }
    sales_order_item {
        uuid id PK
        uuid parent_id FK
        uuid item_id FK
        uuid warehouse_id FK
        decimal qty
        decimal rate
        decimal amount
        decimal delivered_qty
        decimal billed_qty
    }
    delivery_note {
        uuid id PK
        string name UK
        uuid customer_id FK
        bool is_return
        uuid return_against FK
        decimal grand_total
        string status
        int docstatus
    }
    delivery_note_item {
        uuid id PK
        uuid parent_id FK
        uuid item_id FK
        uuid warehouse_id FK
        decimal qty
        decimal rate
        decimal amount
        uuid sales_order_item_id FK
        uuid return_against_item_id FK
        decimal returned_qty
    }
    sales_invoice {
        uuid id PK
        string name UK
        uuid customer_id FK
        date due_date
        decimal grand_total
        decimal outstanding_amount
        string status
        int docstatus
    }
    sales_invoice_item {
        uuid id PK
        uuid parent_id FK
        uuid item_id FK
        decimal qty
        decimal rate
        decimal amount
        uuid sales_order_item_id FK
        uuid delivery_note_item_id FK
    }
```

> `sales_invoice.status` = Draft | Unpaid | Partly Paid | Paid | Overdue | Cancelled. `sales_order.status` = Draft | To Deliver and Bill | To Bill | To Deliver | Completed | Cancelled. `delivery_note.status` là chuỗi theo ERPNext (Draft | To Bill | Completed | Return | Return Issued | Cancelled), chưa khoá enum. `delivery_note_item.return_against_item_id` = dòng DN gốc (khi `is_return`).

## 6. Payment

```mermaid
erDiagram
    mode_of_payment ||--o{ payment_entry : "phương thức"

    payment_entry {
        uuid id PK
        string name UK
        string payment_type
        string party_type
        uuid party_id
        string reference_doctype
        uuid reference_id
        uuid mode_of_payment_id FK
        decimal paid_amount
        string reference_no
        int docstatus
    }
    mode_of_payment {
        uuid id PK
        string name UK
    }
```

> Enum: `payment_type` = Receive | Pay; `party_type` = Customer | Supplier; `reference_doctype` = Sales Invoice | Purchase Invoice; `mode_of_payment.name` = Cash | Bank Transfer.

> 1 Payment Entry ↔ 1 hoá đơn; 1 hoá đơn có thể nhiều Payment Entry (trả nhiều lần). `paid_amount` ≤ `outstanding_amount`.

## Ghi chú thiết kế
- Link theo dòng (`*_item_id`) → tính `received_qty`, `delivered_qty`, `billed_qty`, `returned_qty` → suy ra `per_*`.
- `return_against_item_id`: dòng trả trỏ đúng dòng gốc → cộng `returned_qty` đúng dòng, lấy giá gốc; chặn trả quá `qty - returned_qty`. Dòng trả cũng giữ `purchase_order_item_id`/`sales_order_item_id` của dòng gốc → trừ `received_qty`/`delivered_qty` trên PO/SO (qty âm).
- `*_invoice_item` link cả dòng PO/SO lẫn dòng PR/DN → chặn cancel PR/DN đã lên hoá đơn; cho phép PR/DN không qua PO/SO vẫn lên hoá đơn.
- Polymorphic (`voucher_*`, `ref_*`, `party_*`, `reference_*`) không có FK cứng → validate ở service.
- Index: `stock_ledger_entry(item_id, warehouse_id, posting_datetime)`, `stock_ledger_entry(voucher_type, voucher_id)`, `*_invoice(status, due_date)`, `notification(user_id, is_read)`.
- CHECK constraint (thêm tay trong migration `init_schema`): `docstatus IN (0,1,2)` trên mọi chứng từ; `bin.actual_qty >= 0`; `payment_entry.paid_amount > 0`; PR/DN `is_return` ⇔ `return_against IS NOT NULL`.
- FK tới master/chứng từ nguồn là `ON DELETE RESTRICT`; bảng dòng `ON DELETE CASCADE` theo header (chỉ có tác dụng khi xoá Draft).
- Prisma: `updated_at` là `@updatedAt` (không có default ở DB) → câu SQL raw INSERT/UPDATE phải tự set `updated_at = now()`.
- Chừa mở rộng: thêm `company_id` (SaaS), `uom_conversion`, `price_list`, `is_return` trên invoice (Credit/Debit Note).

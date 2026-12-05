# Mini ERP – DB Schema (bản tinh gọn)

> Quy ước chung (không vẽ lặp lại):
> - Cài đặt thật: `backend/prisma/schema.prisma` + `backend/prisma/migrations/`. Sửa schema thì sửa cả file này.
> - Mọi bảng: `id uuid PK`, `created_at`, `updated_at`, `created_by`, `updated_by` (uuid user, không FK). Ngoại lệ: `naming_series` (PK `prefix`, không audit), `user_role` (PK `(user_id, role)`, chỉ `created_at/created_by`).
> - Loại/trạng thái chứng từ (`stock_entry_type`, `voucher_type`, mọi `status`, `payment_type`, `party_type`, `reference_doctype`): cột **text giữ nguyên chữ ERPNext** ("Material Receipt", "Partly Paid"…) + CHECK giới hạn giá trị. API/FE dùng thẳng các chữ này. Hằng số TS: `backend/src/common/erp-enums.ts`. Riêng `user_role.role`, `notification.kind` là Postgres enum (giá trị không có dấu cách).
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
        int token_version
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

> Enum: `user_role.role` = ADMIN | STOCK | SALES | PURCHASE (1 user nhiều role, PK `(user_id, role)`, xem `MiniERP_Roles.md`); `notification.kind` = STOCK_LOW | INVOICE_OVERDUE | DATA_INTEGRITY; `user.token_version` tăng khi đổi/đặt lại mật khẩu → access token cũ hết hiệu lực ngay; `naming_series.prefix` = PO- / PR- / SINV- …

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
        decimal returned_qty
    }
    purchase_receipt {
        uuid id PK
        string name UK
        uuid supplier_id FK
        bool is_return
        uuid return_against FK
        decimal grand_total
        decimal per_billed
        decimal per_returned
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
        decimal billed_qty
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

> `purchase_invoice.status` = Draft | Unpaid | Partly Paid | Paid | Overdue | Cancelled. `purchase_order.status` = Draft | To Receive and Bill | To Bill | To Receive | Completed | Closed | Cancelled. `purchase_receipt.status` = Draft | To Bill | Completed | Return | Return Issued | Cancelled (dùng chung với DN). `purchase_receipt_item.return_against_item_id` = dòng PR gốc (khi `is_return`).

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
        decimal returned_qty
    }
    delivery_note {
        uuid id PK
        string name UK
        uuid customer_id FK
        bool is_return
        uuid return_against FK
        decimal grand_total
        decimal per_billed
        decimal per_returned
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
        decimal billed_qty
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

> `sales_invoice.status` = Draft | Unpaid | Partly Paid | Paid | Overdue | Cancelled. `sales_order.status` = Draft | To Deliver and Bill | To Bill | To Deliver | Completed | Closed | Cancelled. `delivery_note.status` = Draft | To Bill | Completed | Return | Return Issued | Cancelled (giống PR). `delivery_note_item.return_against_item_id` = dòng DN gốc (khi `is_return`).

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
- **Số lượng trên dòng PO/SO** (theo ERPNext): `received_qty`/`delivered_qty` là số **ròng** (đã nhận/giao trừ đã trả); `returned_qty` là tổng đã trả, chỉ tăng. Số gộp đã từng nhận/giao = ròng + `returned_qty`, tính khi đọc. `per_received`/`per_delivered` và kiểm tra nhận/giao vượt dùng số ròng.
- **Trả hàng** (`is_return`, qty âm trên dòng — kiểm tra ở service): dòng trả trỏ `return_against_item_id` = dòng PR/DN gốc và giữ `purchase_order_item_id`/`sales_order_item_id` của dòng gốc. Submit return trong 1 transaction:
  1. Ghi SLE + Bin (PR return xuất theo rate PR gốc; DN return nhập theo giá vốn lúc xuất).
  2. Dòng gốc: `returned_qty += số trả` (chặn vượt `qty - returned_qty`) → `per_returned`, status PR/DN gốc (`Return Issued` khi = 100%).
  3. Dòng PO/SO: `received_qty`/`delivered_qty −= số trả`, `returned_qty += số trả` → `per_*`, status PO/SO tính lại (đơn quay về To Receive/To Deliver).
  4. **Không** đụng `billed_qty` hay hoá đơn.
  Cancel return đảo ngược cả 3 bước; chặn nếu số ròng sau đó vượt `qty` (đã giao/nhận bù) hoặc làm tồn âm.
- **Trả để giao bù**: lập PR/DN mới như thường. **Trả để hoàn tiền / không giao tiếp**: user **Close** đơn (status `Closed`, chỉ khi `docstatus = 1`, mở lại được). Hoàn tiền trên hoá đơn cần Credit/Debit Note — ngoài phạm vi, hoá đơn vẫn giữ nguyên công nợ.
- `billed_qty` trên dòng PR/DN: cộng khi submit hoá đơn link dòng đó → chặn lên hoá đơn vượt, tính `per_billed` PR/DN.
- `*_invoice_item` link cả dòng PO/SO lẫn dòng PR/DN → chặn cancel PR/DN đã lên hoá đơn; cho phép PR/DN không qua PO/SO vẫn lên hoá đơn.
- Polymorphic (`voucher_*`, `ref_*`, `party_*`, `reference_*`) không có FK cứng → validate ở service.
- Index: `stock_ledger_entry(item_id, warehouse_id, posting_datetime)`, `stock_ledger_entry(voucher_type, voucher_id)`, `*_invoice(status, due_date)`, `notification(user_id, is_read)`.
- **`docstatus` vs `status`**: `docstatus` là nguồn sự thật của vòng đời (0/1/2). `status` là trạng thái tiến độ, enum riêng theo nhóm chứng từ, lưu trong DB nhưng là giá trị **dẫn xuất** — chỉ hàm `computeStatus()` ghi, trong cùng transaction với thay đổi số liệu. `Draft` ⇔ `docstatus = 0`, `Cancelled` ⇔ `docstatus = 2` (CHECK). Stock Entry, Payment Entry không có `status`.
- Thứ tự ưu tiên status hoá đơn: `Paid` (outstanding = 0) > `Overdue` (outstanding > 0 và `due_date` < hôm nay) > `Partly Paid` > `Unpaid`.
- CHECK constraint (thêm tay trong migration): `docstatus IN (0,1,2)`; `status` khớp `docstatus`; `bin.actual_qty >= 0`; `payment_entry.paid_amount > 0`; PR/DN `is_return` ⇔ `return_against IS NOT NULL`; các cột `*_qty` tích luỹ (`received/delivered/billed/returned_qty`) `>= 0`.
- Partial unique `stock_ledger_entry(voucher_detail_id, warehouse_id) WHERE is_cancelled = false` → 1 dòng chứng từ không ghi sổ 2 lần vào cùng kho (Transfer vẫn ghi 2 kho).

## View báo cáo (migration `report_views`)

| View | Nội dung |
|---|---|
| `v_sales_register` / `v_purchase_register` | Hoá đơn đã submit + tên đối tác, tổng, đã trả, còn nợ, status, số dòng |
| `v_stock_balance` | Tồn theo item × kho + nhóm hàng, giá vốn, giá trị, `below_min_qty` |
| `v_stock_ledger` | Sổ kho còn hiệu lực (ẩn bút toán gốc + đảo ngược đã huỷ) |
| `v_accounts_receivable` / `v_accounts_payable` | Hoá đơn còn nợ + `age_days` (từ hạn, không có hạn thì từ ngày HĐ, giờ VN) |

Prisma không quản lý view: sửa view = migration mới `CREATE OR REPLACE VIEW`; sau đó chạy lại `npm run db:bi-user` để cấp quyền cho user BI.

## Migration

| Migration | Nội dung |
|---|---|
| `init_schema` | 29 bảng, index, CHECK docstatus / tồn âm / trả hàng |
| `returns_and_status` | Số ròng + `returned_qty`, `billed_qty`, `per_billed/per_returned`, status khớp docstatus, partial unique SLE |
| `erpnext_text_enums` | Loại/trạng thái từ Postgres enum → text + CHECK (chữ ERPNext) |
| `report_views` | 6 view báo cáo |
| `token_version_integrity` | `user.token_version`, `notification_kind` thêm `DATA_INTEGRITY` |
- FK tới master/chứng từ nguồn là `ON DELETE RESTRICT`; bảng dòng `ON DELETE CASCADE` theo header (chỉ có tác dụng khi xoá Draft).
- Prisma: `updated_at` là `@updatedAt` (không có default ở DB) → câu SQL raw INSERT/UPDATE phải tự set `updated_at = now()`.
- Chừa mở rộng: thêm `company_id` (SaaS), `uom_conversion`, `price_list`, `is_return` trên invoice (Credit/Debit Note).

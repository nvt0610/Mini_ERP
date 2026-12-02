-- Báo cáo dạng PostgreSQL View (Overview 5.9): tên rõ, cột phẳng có tên ERPNext,
-- để API đọc và để Power BI / công cụ BI đọc thẳng bằng user read-only.
-- Prisma không quản lý view: sửa view = tạo migration mới với CREATE OR REPLACE VIEW.
-- "Hôm nay" cho tuổi nợ tính theo giờ VN (cùng mặc định APP_TIMEZONE của app).

-- Sales Register: hoá đơn bán đã submit
CREATE VIEW "v_sales_register" AS
SELECT
  si.id,
  si.name,
  si.posting_date,
  si.due_date,
  si.customer_id,
  c.customer_name,
  si.grand_total,
  si.outstanding_amount,
  si.grand_total - si.outstanding_amount AS paid_amount,
  si.status,
  (SELECT count(*) FROM "sales_invoice_item" i WHERE i.parent_id = si.id) AS item_count
FROM "sales_invoice" si
JOIN "customer" c ON c.id = si.customer_id
WHERE si.docstatus = 1;

-- Purchase Register: hoá đơn mua đã submit
CREATE VIEW "v_purchase_register" AS
SELECT
  pi.id,
  pi.name,
  pi.posting_date,
  pi.due_date,
  pi.supplier_id,
  s.supplier_name,
  pi.grand_total,
  pi.outstanding_amount,
  pi.grand_total - pi.outstanding_amount AS paid_amount,
  pi.status,
  (SELECT count(*) FROM "purchase_invoice_item" i WHERE i.parent_id = pi.id) AS item_count
FROM "purchase_invoice" pi
JOIN "supplier" s ON s.id = pi.supplier_id
WHERE pi.docstatus = 1;

-- Stock Balance: tồn theo item × kho
CREATE VIEW "v_stock_balance" AS
SELECT
  b.id,
  b.item_id,
  it.item_code,
  it.item_name,
  ig.name AS item_group,
  b.warehouse_id,
  w.name AS warehouse,
  b.actual_qty,
  b.valuation_rate,
  b.stock_value,
  it.min_qty,
  (it.min_qty > 0 AND b.actual_qty < it.min_qty) AS below_min_qty
FROM "bin" b
JOIN "item" it ON it.id = b.item_id
JOIN "item_group" ig ON ig.id = it.item_group_id
JOIN "warehouse" w ON w.id = b.warehouse_id;

-- Stock Ledger: sổ kho còn hiệu lực (ẩn bút toán gốc + đảo ngược đã huỷ)
CREATE VIEW "v_stock_ledger" AS
SELECT
  sle.id,
  sle.posting_datetime,
  sle.item_id,
  it.item_code,
  it.item_name,
  sle.warehouse_id,
  w.name AS warehouse,
  sle.actual_qty,
  sle.qty_after_transaction,
  sle.incoming_rate,
  sle.valuation_rate,
  sle.stock_value_difference,
  sle.voucher_type,
  sle.voucher_id,
  sle.voucher_detail_id
FROM "stock_ledger_entry" sle
JOIN "item" it ON it.id = sle.item_id
JOIN "warehouse" w ON w.id = sle.warehouse_id
WHERE sle.is_cancelled = false;

-- Công nợ phải thu / phải trả: hoá đơn còn nợ + tuổi nợ (từ hạn, không có hạn thì từ ngày HĐ)
CREATE VIEW "v_accounts_receivable" AS
SELECT
  si.id AS invoice_id,
  si.name AS invoice,
  si.customer_id AS party_id,
  c.customer_name AS party_name,
  si.posting_date,
  si.due_date,
  si.outstanding_amount,
  GREATEST(0, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - COALESCE(si.due_date, si.posting_date)) AS age_days
FROM "sales_invoice" si
JOIN "customer" c ON c.id = si.customer_id
WHERE si.docstatus = 1 AND si.outstanding_amount > 0;

CREATE VIEW "v_accounts_payable" AS
SELECT
  pi.id AS invoice_id,
  pi.name AS invoice,
  pi.supplier_id AS party_id,
  s.supplier_name AS party_name,
  pi.posting_date,
  pi.due_date,
  pi.outstanding_amount,
  GREATEST(0, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - COALESCE(pi.due_date, pi.posting_date)) AS age_days
FROM "purchase_invoice" pi
JOIN "supplier" s ON s.id = pi.supplier_id
WHERE pi.docstatus = 1 AND pi.outstanding_amount > 0;

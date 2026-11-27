-- Loại/trạng thái chứng từ: Postgres enum -> text + CHECK, giữ nguyên chữ ERPNext.
-- Lý do: Prisma enum không có dấu cách nên API phải trả mã (MATERIAL_RECEIPT); text cho phép
-- API/FE dùng thẳng "Material Receipt" như ERPNext. Đổi kiểu tại chỗ (USING ::text), không mất dữ liệu.

ALTER TABLE "stock_entry" ALTER COLUMN "stock_entry_type" TYPE TEXT USING "stock_entry_type"::text;
ALTER TABLE "stock_entry" ADD CONSTRAINT "stock_entry_stock_entry_type_check" CHECK ("stock_entry_type" IN ('Material Receipt', 'Material Issue', 'Material Transfer'));

ALTER TABLE "stock_ledger_entry" ALTER COLUMN "voucher_type" TYPE TEXT USING "voucher_type"::text;
ALTER TABLE "stock_ledger_entry" ADD CONSTRAINT "stock_ledger_entry_voucher_type_check" CHECK ("voucher_type" IN ('Purchase Receipt', 'Delivery Note', 'Stock Entry'));

ALTER TABLE "purchase_order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "purchase_order" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
ALTER TABLE "purchase_order" ALTER COLUMN "status" SET DEFAULT 'Draft';
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_status_check" CHECK ("status" IN ('Draft', 'To Receive and Bill', 'To Bill', 'To Receive', 'Completed', 'Closed', 'Cancelled'));

ALTER TABLE "sales_order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "sales_order" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
ALTER TABLE "sales_order" ALTER COLUMN "status" SET DEFAULT 'Draft';
ALTER TABLE "sales_order" ADD CONSTRAINT "sales_order_status_check" CHECK ("status" IN ('Draft', 'To Deliver and Bill', 'To Bill', 'To Deliver', 'Completed', 'Closed', 'Cancelled'));

ALTER TABLE "purchase_receipt" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "purchase_receipt" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
ALTER TABLE "purchase_receipt" ALTER COLUMN "status" SET DEFAULT 'Draft';
ALTER TABLE "purchase_receipt" ADD CONSTRAINT "purchase_receipt_status_check" CHECK ("status" IN ('Draft', 'To Bill', 'Completed', 'Return', 'Return Issued', 'Cancelled'));

ALTER TABLE "delivery_note" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "delivery_note" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
ALTER TABLE "delivery_note" ALTER COLUMN "status" SET DEFAULT 'Draft';
ALTER TABLE "delivery_note" ADD CONSTRAINT "delivery_note_status_check" CHECK ("status" IN ('Draft', 'To Bill', 'Completed', 'Return', 'Return Issued', 'Cancelled'));

ALTER TABLE "purchase_invoice" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "purchase_invoice" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
ALTER TABLE "purchase_invoice" ALTER COLUMN "status" SET DEFAULT 'Draft';
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_status_check" CHECK ("status" IN ('Draft', 'Unpaid', 'Partly Paid', 'Paid', 'Overdue', 'Cancelled'));

ALTER TABLE "sales_invoice" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "sales_invoice" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
ALTER TABLE "sales_invoice" ALTER COLUMN "status" SET DEFAULT 'Draft';
ALTER TABLE "sales_invoice" ADD CONSTRAINT "sales_invoice_status_check" CHECK ("status" IN ('Draft', 'Unpaid', 'Partly Paid', 'Paid', 'Overdue', 'Cancelled'));

ALTER TABLE "payment_entry" ALTER COLUMN "payment_type" TYPE TEXT USING "payment_type"::text;
ALTER TABLE "payment_entry" ADD CONSTRAINT "payment_entry_payment_type_check" CHECK ("payment_type" IN ('Receive', 'Pay'));

ALTER TABLE "payment_entry" ALTER COLUMN "party_type" TYPE TEXT USING "party_type"::text;
ALTER TABLE "payment_entry" ADD CONSTRAINT "payment_entry_party_type_check" CHECK ("party_type" IN ('Customer', 'Supplier'));

ALTER TABLE "payment_entry" ALTER COLUMN "reference_doctype" TYPE TEXT USING "reference_doctype"::text;
ALTER TABLE "payment_entry" ADD CONSTRAINT "payment_entry_reference_doctype_check" CHECK ("reference_doctype" IN ('Sales Invoice', 'Purchase Invoice'));

-- Bỏ các kiểu enum không còn dùng
DROP TYPE "stock_entry_type";
DROP TYPE "stock_voucher_type";
DROP TYPE "purchase_order_status";
DROP TYPE "sales_order_status";
DROP TYPE "stock_doc_status";
DROP TYPE "invoice_status";
DROP TYPE "payment_type";
DROP TYPE "party_type";
DROP TYPE "invoice_doctype";

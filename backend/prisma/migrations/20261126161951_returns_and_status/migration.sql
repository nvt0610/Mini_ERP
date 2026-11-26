-- Trả hàng & status (docs/MiniERP_Schema.md "Ghi chú thiết kế", Overview mục 9).
-- received_qty/delivered_qty trên dòng PO/SO là số RÒNG; returned_qty là tổng đã trả.

-- CreateEnum
CREATE TYPE "stock_doc_status" AS ENUM ('Draft', 'To Bill', 'Completed', 'Return', 'Return Issued', 'Cancelled');

-- AlterEnum: thêm Closed (đóng đơn khi không nhận/giao tiếp, vd. trả hàng để hoàn tiền)
ALTER TYPE "purchase_order_status" ADD VALUE 'Closed';
ALTER TYPE "sales_order_status" ADD VALUE 'Closed';

-- Dòng PO/SO: tổng đã trả
ALTER TABLE "purchase_order_item" ADD COLUMN "returned_qty" DECIMAL(18,3) NOT NULL DEFAULT 0;
ALTER TABLE "sales_order_item"    ADD COLUMN "returned_qty" DECIMAL(18,3) NOT NULL DEFAULT 0;

-- Dòng PR/DN: đã lên hoá đơn
ALTER TABLE "purchase_receipt_item" ADD COLUMN "billed_qty" DECIMAL(18,3) NOT NULL DEFAULT 0;
ALTER TABLE "delivery_note_item"    ADD COLUMN "billed_qty" DECIMAL(18,3) NOT NULL DEFAULT 0;

-- Header PR/DN: tiến độ + status chuyển String -> enum (giữ dữ liệu, không drop cột)
ALTER TABLE "purchase_receipt"
  ADD COLUMN "per_billed"   DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "per_returned" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ALTER COLUMN "status" DROP DEFAULT,
  ALTER COLUMN "status" TYPE "stock_doc_status" USING "status"::"stock_doc_status",
  ALTER COLUMN "status" SET DEFAULT 'Draft';

ALTER TABLE "delivery_note"
  ADD COLUMN "per_billed"   DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "per_returned" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ALTER COLUMN "status" DROP DEFAULT,
  ALTER COLUMN "status" TYPE "stock_doc_status" USING "status"::"stock_doc_status",
  ALTER COLUMN "status" SET DEFAULT 'Draft';

-- ───── Thêm tay (Prisma không biểu diễn được) ─────

-- status khớp docstatus: Draft <=> 0, Cancelled <=> 2
ALTER TABLE "purchase_order"   ADD CONSTRAINT "purchase_order_status_docstatus_check"
  CHECK (("docstatus" = 0) = ("status"::text = 'Draft') AND ("docstatus" = 2) = ("status"::text = 'Cancelled'));
ALTER TABLE "purchase_receipt" ADD CONSTRAINT "purchase_receipt_status_docstatus_check"
  CHECK (("docstatus" = 0) = ("status"::text = 'Draft') AND ("docstatus" = 2) = ("status"::text = 'Cancelled'));
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_status_docstatus_check"
  CHECK (("docstatus" = 0) = ("status"::text = 'Draft') AND ("docstatus" = 2) = ("status"::text = 'Cancelled'));
ALTER TABLE "sales_order"      ADD CONSTRAINT "sales_order_status_docstatus_check"
  CHECK (("docstatus" = 0) = ("status"::text = 'Draft') AND ("docstatus" = 2) = ("status"::text = 'Cancelled'));
ALTER TABLE "delivery_note"    ADD CONSTRAINT "delivery_note_status_docstatus_check"
  CHECK (("docstatus" = 0) = ("status"::text = 'Draft') AND ("docstatus" = 2) = ("status"::text = 'Cancelled'));
ALTER TABLE "sales_invoice"    ADD CONSTRAINT "sales_invoice_status_docstatus_check"
  CHECK (("docstatus" = 0) = ("status"::text = 'Draft') AND ("docstatus" = 2) = ("status"::text = 'Cancelled'));

-- Số lượng tích luỹ không âm
ALTER TABLE "purchase_order_item"   ADD CONSTRAINT "purchase_order_item_qty_counters_check"
  CHECK ("received_qty" >= 0 AND "billed_qty" >= 0 AND "returned_qty" >= 0);
ALTER TABLE "sales_order_item"      ADD CONSTRAINT "sales_order_item_qty_counters_check"
  CHECK ("delivered_qty" >= 0 AND "billed_qty" >= 0 AND "returned_qty" >= 0);
ALTER TABLE "purchase_receipt_item" ADD CONSTRAINT "purchase_receipt_item_qty_counters_check"
  CHECK ("billed_qty" >= 0 AND "returned_qty" >= 0);
ALTER TABLE "delivery_note_item"    ADD CONSTRAINT "delivery_note_item_qty_counters_check"
  CHECK ("billed_qty" >= 0 AND "returned_qty" >= 0);

-- Chặn ghi sổ kho trùng: 1 dòng chứng từ chỉ ghi 1 SLE còn hiệu lực cho mỗi kho
CREATE UNIQUE INDEX "stock_ledger_entry_active_detail_warehouse_key"
  ON "stock_ledger_entry" ("voucher_detail_id", "warehouse_id") WHERE "is_cancelled" = false;

-- CreateEnum
CREATE TYPE "role" AS ENUM ('ADMIN', 'STOCK', 'SALES', 'PURCHASE');

-- CreateEnum
CREATE TYPE "notification_kind" AS ENUM ('STOCK_LOW', 'INVOICE_OVERDUE');

-- CreateEnum
CREATE TYPE "stock_entry_type" AS ENUM ('Material Receipt', 'Material Issue', 'Material Transfer');

-- CreateEnum
CREATE TYPE "stock_voucher_type" AS ENUM ('Purchase Receipt', 'Delivery Note', 'Stock Entry');

-- CreateEnum
CREATE TYPE "purchase_order_status" AS ENUM ('Draft', 'To Receive and Bill', 'To Bill', 'To Receive', 'Completed', 'Cancelled');

-- CreateEnum
CREATE TYPE "sales_order_status" AS ENUM ('Draft', 'To Deliver and Bill', 'To Bill', 'To Deliver', 'Completed', 'Cancelled');

-- CreateEnum
CREATE TYPE "invoice_status" AS ENUM ('Draft', 'Unpaid', 'Partly Paid', 'Paid', 'Overdue', 'Cancelled');

-- CreateEnum
CREATE TYPE "payment_type" AS ENUM ('Receive', 'Pay');

-- CreateEnum
CREATE TYPE "party_type" AS ENUM ('Customer', 'Supplier');

-- CreateEnum
CREATE TYPE "invoice_doctype" AS ENUM ('Sales Invoice', 'Purchase Invoice');

-- CreateTable
CREATE TABLE "user" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_role" (
    "user_id" UUID NOT NULL,
    "role" "role" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "user_role_pkey" PRIMARY KEY ("user_id","role")
);

-- CreateTable
CREATE TABLE "refresh_token" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "refresh_token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "notification_kind" NOT NULL,
    "title" TEXT NOT NULL,
    "ref_doctype" TEXT,
    "ref_id" UUID,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "naming_series" (
    "prefix" TEXT NOT NULL,
    "current" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "naming_series_pkey" PRIMARY KEY ("prefix")
);

-- CreateTable
CREATE TABLE "item_group" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "item_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "uom" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "uom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item" (
    "id" UUID NOT NULL,
    "item_code" TEXT NOT NULL,
    "item_name" TEXT NOT NULL,
    "item_group_id" UUID NOT NULL,
    "uom_id" UUID NOT NULL,
    "is_stock_item" BOOLEAN NOT NULL DEFAULT true,
    "min_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "standard_buying_rate" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "standard_selling_rate" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer" (
    "id" UUID NOT NULL,
    "customer_name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier" (
    "id" UUID NOT NULL,
    "supplier_name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bin" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "actual_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "valuation_rate" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "stock_value" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "bin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_ledger_entry" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "posting_datetime" TIMESTAMPTZ(6) NOT NULL,
    "actual_qty" DECIMAL(18,3) NOT NULL,
    "qty_after_transaction" DECIMAL(18,3) NOT NULL,
    "incoming_rate" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "valuation_rate" DECIMAL(18,6) NOT NULL,
    "stock_value_difference" DECIMAL(18,2) NOT NULL,
    "voucher_type" "stock_voucher_type" NOT NULL,
    "voucher_id" UUID NOT NULL,
    "voucher_detail_id" UUID NOT NULL,
    "is_cancelled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "stock_ledger_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_entry" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "stock_entry_type" "stock_entry_type" NOT NULL,
    "posting_date" DATE NOT NULL,
    "docstatus" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "stock_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_entry_item" (
    "id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "s_warehouse_id" UUID,
    "t_warehouse_id" UUID,
    "qty" DECIMAL(18,3) NOT NULL,
    "basic_rate" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "stock_entry_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "schedule_date" DATE,
    "grand_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "per_received" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "per_billed" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "status" "purchase_order_status" NOT NULL DEFAULT 'Draft',
    "docstatus" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "purchase_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_item" (
    "id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "rate" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "received_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "billed_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "purchase_order_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipt" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "is_return" BOOLEAN NOT NULL DEFAULT false,
    "return_against" UUID,
    "grand_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'Draft',
    "docstatus" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "purchase_receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipt_item" (
    "id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "rate" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "purchase_order_item_id" UUID,
    "return_against_item_id" UUID,
    "returned_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "purchase_receipt_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "due_date" DATE,
    "grand_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "outstanding_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "status" "invoice_status" NOT NULL DEFAULT 'Draft',
    "docstatus" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "purchase_invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice_item" (
    "id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "rate" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "purchase_order_item_id" UUID,
    "purchase_receipt_item_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "purchase_invoice_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_order" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "delivery_date" DATE,
    "grand_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "per_delivered" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "per_billed" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "status" "sales_order_status" NOT NULL DEFAULT 'Draft',
    "docstatus" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "sales_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_order_item" (
    "id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "rate" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "delivered_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "billed_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "sales_order_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_note" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "is_return" BOOLEAN NOT NULL DEFAULT false,
    "return_against" UUID,
    "grand_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'Draft',
    "docstatus" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "delivery_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_note_item" (
    "id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "rate" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "sales_order_item_id" UUID,
    "return_against_item_id" UUID,
    "returned_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "delivery_note_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "due_date" DATE,
    "grand_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "outstanding_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "status" "invoice_status" NOT NULL DEFAULT 'Draft',
    "docstatus" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "sales_invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice_item" (
    "id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "rate" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "sales_order_item_id" UUID,
    "delivery_note_item_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "sales_invoice_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mode_of_payment" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "mode_of_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_entry" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "posting_date" DATE NOT NULL,
    "payment_type" "payment_type" NOT NULL,
    "party_type" "party_type" NOT NULL,
    "party_id" UUID NOT NULL,
    "reference_doctype" "invoice_doctype" NOT NULL,
    "reference_id" UUID NOT NULL,
    "mode_of_payment_id" UUID NOT NULL,
    "paid_amount" DECIMAL(18,2) NOT NULL,
    "reference_no" TEXT,
    "docstatus" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "payment_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE INDEX "user_role_role_idx" ON "user_role"("role");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_token_token_hash_key" ON "refresh_token"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_token_user_id_idx" ON "refresh_token"("user_id");

-- CreateIndex
CREATE INDEX "notification_user_id_is_read_idx" ON "notification"("user_id", "is_read");

-- CreateIndex
CREATE UNIQUE INDEX "item_group_name_key" ON "item_group"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uom_name_key" ON "uom"("name");

-- CreateIndex
CREATE UNIQUE INDEX "item_item_code_key" ON "item"("item_code");

-- CreateIndex
CREATE INDEX "item_item_group_id_idx" ON "item"("item_group_id");

-- CreateIndex
CREATE INDEX "item_uom_id_idx" ON "item"("uom_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_name_key" ON "warehouse"("name");

-- CreateIndex
CREATE INDEX "bin_warehouse_id_idx" ON "bin"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "bin_item_id_warehouse_id_key" ON "bin"("item_id", "warehouse_id");

-- CreateIndex
CREATE INDEX "stock_ledger_entry_item_id_warehouse_id_posting_datetime_idx" ON "stock_ledger_entry"("item_id", "warehouse_id", "posting_datetime");

-- CreateIndex
CREATE INDEX "stock_ledger_entry_voucher_type_voucher_id_idx" ON "stock_ledger_entry"("voucher_type", "voucher_id");

-- CreateIndex
CREATE INDEX "stock_ledger_entry_voucher_detail_id_idx" ON "stock_ledger_entry"("voucher_detail_id");

-- CreateIndex
CREATE INDEX "stock_ledger_entry_warehouse_id_idx" ON "stock_ledger_entry"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_entry_name_key" ON "stock_entry"("name");

-- CreateIndex
CREATE INDEX "stock_entry_docstatus_idx" ON "stock_entry"("docstatus");

-- CreateIndex
CREATE INDEX "stock_entry_item_item_id_idx" ON "stock_entry_item"("item_id");

-- CreateIndex
CREATE INDEX "stock_entry_item_s_warehouse_id_idx" ON "stock_entry_item"("s_warehouse_id");

-- CreateIndex
CREATE INDEX "stock_entry_item_t_warehouse_id_idx" ON "stock_entry_item"("t_warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_entry_item_parent_id_idx_key" ON "stock_entry_item"("parent_id", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_name_key" ON "purchase_order"("name");

-- CreateIndex
CREATE INDEX "purchase_order_supplier_id_idx" ON "purchase_order"("supplier_id");

-- CreateIndex
CREATE INDEX "purchase_order_status_idx" ON "purchase_order"("status");

-- CreateIndex
CREATE INDEX "purchase_order_item_item_id_idx" ON "purchase_order_item"("item_id");

-- CreateIndex
CREATE INDEX "purchase_order_item_warehouse_id_idx" ON "purchase_order_item"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_item_parent_id_idx_key" ON "purchase_order_item"("parent_id", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_name_key" ON "purchase_receipt"("name");

-- CreateIndex
CREATE INDEX "purchase_receipt_supplier_id_idx" ON "purchase_receipt"("supplier_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_return_against_idx" ON "purchase_receipt"("return_against");

-- CreateIndex
CREATE INDEX "purchase_receipt_item_item_id_idx" ON "purchase_receipt_item"("item_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_item_warehouse_id_idx" ON "purchase_receipt_item"("warehouse_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_item_purchase_order_item_id_idx" ON "purchase_receipt_item"("purchase_order_item_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_item_return_against_item_id_idx" ON "purchase_receipt_item"("return_against_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_item_parent_id_idx_key" ON "purchase_receipt_item"("parent_id", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoice_name_key" ON "purchase_invoice"("name");

-- CreateIndex
CREATE INDEX "purchase_invoice_supplier_id_idx" ON "purchase_invoice"("supplier_id");

-- CreateIndex
CREATE INDEX "purchase_invoice_status_due_date_idx" ON "purchase_invoice"("status", "due_date");

-- CreateIndex
CREATE INDEX "purchase_invoice_item_item_id_idx" ON "purchase_invoice_item"("item_id");

-- CreateIndex
CREATE INDEX "purchase_invoice_item_purchase_order_item_id_idx" ON "purchase_invoice_item"("purchase_order_item_id");

-- CreateIndex
CREATE INDEX "purchase_invoice_item_purchase_receipt_item_id_idx" ON "purchase_invoice_item"("purchase_receipt_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoice_item_parent_id_idx_key" ON "purchase_invoice_item"("parent_id", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "sales_order_name_key" ON "sales_order"("name");

-- CreateIndex
CREATE INDEX "sales_order_customer_id_idx" ON "sales_order"("customer_id");

-- CreateIndex
CREATE INDEX "sales_order_status_idx" ON "sales_order"("status");

-- CreateIndex
CREATE INDEX "sales_order_item_item_id_idx" ON "sales_order_item"("item_id");

-- CreateIndex
CREATE INDEX "sales_order_item_warehouse_id_idx" ON "sales_order_item"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_order_item_parent_id_idx_key" ON "sales_order_item"("parent_id", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_note_name_key" ON "delivery_note"("name");

-- CreateIndex
CREATE INDEX "delivery_note_customer_id_idx" ON "delivery_note"("customer_id");

-- CreateIndex
CREATE INDEX "delivery_note_return_against_idx" ON "delivery_note"("return_against");

-- CreateIndex
CREATE INDEX "delivery_note_item_item_id_idx" ON "delivery_note_item"("item_id");

-- CreateIndex
CREATE INDEX "delivery_note_item_warehouse_id_idx" ON "delivery_note_item"("warehouse_id");

-- CreateIndex
CREATE INDEX "delivery_note_item_sales_order_item_id_idx" ON "delivery_note_item"("sales_order_item_id");

-- CreateIndex
CREATE INDEX "delivery_note_item_return_against_item_id_idx" ON "delivery_note_item"("return_against_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_note_item_parent_id_idx_key" ON "delivery_note_item"("parent_id", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoice_name_key" ON "sales_invoice"("name");

-- CreateIndex
CREATE INDEX "sales_invoice_customer_id_idx" ON "sales_invoice"("customer_id");

-- CreateIndex
CREATE INDEX "sales_invoice_status_due_date_idx" ON "sales_invoice"("status", "due_date");

-- CreateIndex
CREATE INDEX "sales_invoice_item_item_id_idx" ON "sales_invoice_item"("item_id");

-- CreateIndex
CREATE INDEX "sales_invoice_item_sales_order_item_id_idx" ON "sales_invoice_item"("sales_order_item_id");

-- CreateIndex
CREATE INDEX "sales_invoice_item_delivery_note_item_id_idx" ON "sales_invoice_item"("delivery_note_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoice_item_parent_id_idx_key" ON "sales_invoice_item"("parent_id", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "mode_of_payment_name_key" ON "mode_of_payment"("name");

-- CreateIndex
CREATE UNIQUE INDEX "payment_entry_name_key" ON "payment_entry"("name");

-- CreateIndex
CREATE INDEX "payment_entry_reference_doctype_reference_id_idx" ON "payment_entry"("reference_doctype", "reference_id");

-- CreateIndex
CREATE INDEX "payment_entry_party_type_party_id_idx" ON "payment_entry"("party_type", "party_id");

-- CreateIndex
CREATE INDEX "payment_entry_mode_of_payment_id_idx" ON "payment_entry"("mode_of_payment_id");

-- AddForeignKey
ALTER TABLE "user_role" ADD CONSTRAINT "user_role_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_token" ADD CONSTRAINT "refresh_token_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item" ADD CONSTRAINT "item_item_group_id_fkey" FOREIGN KEY ("item_group_id") REFERENCES "item_group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item" ADD CONSTRAINT "item_uom_id_fkey" FOREIGN KEY ("uom_id") REFERENCES "uom"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bin" ADD CONSTRAINT "bin_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bin" ADD CONSTRAINT "bin_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger_entry" ADD CONSTRAINT "stock_ledger_entry_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger_entry" ADD CONSTRAINT "stock_ledger_entry_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entry_item" ADD CONSTRAINT "stock_entry_item_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "stock_entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entry_item" ADD CONSTRAINT "stock_entry_item_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entry_item" ADD CONSTRAINT "stock_entry_item_s_warehouse_id_fkey" FOREIGN KEY ("s_warehouse_id") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entry_item" ADD CONSTRAINT "stock_entry_item_t_warehouse_id_fkey" FOREIGN KEY ("t_warehouse_id") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "purchase_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt" ADD CONSTRAINT "purchase_receipt_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt" ADD CONSTRAINT "purchase_receipt_return_against_fkey" FOREIGN KEY ("return_against") REFERENCES "purchase_receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_item" ADD CONSTRAINT "purchase_receipt_item_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "purchase_receipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_item" ADD CONSTRAINT "purchase_receipt_item_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_item" ADD CONSTRAINT "purchase_receipt_item_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_item" ADD CONSTRAINT "purchase_receipt_item_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_item" ADD CONSTRAINT "purchase_receipt_item_return_against_item_id_fkey" FOREIGN KEY ("return_against_item_id") REFERENCES "purchase_receipt_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "purchase_invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_purchase_receipt_item_id_fkey" FOREIGN KEY ("purchase_receipt_item_id") REFERENCES "purchase_receipt_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order" ADD CONSTRAINT "sales_order_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_item" ADD CONSTRAINT "sales_order_item_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "sales_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_item" ADD CONSTRAINT "sales_order_item_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_item" ADD CONSTRAINT "sales_order_item_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note" ADD CONSTRAINT "delivery_note_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note" ADD CONSTRAINT "delivery_note_return_against_fkey" FOREIGN KEY ("return_against") REFERENCES "delivery_note"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note_item" ADD CONSTRAINT "delivery_note_item_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "delivery_note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note_item" ADD CONSTRAINT "delivery_note_item_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note_item" ADD CONSTRAINT "delivery_note_item_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note_item" ADD CONSTRAINT "delivery_note_item_sales_order_item_id_fkey" FOREIGN KEY ("sales_order_item_id") REFERENCES "sales_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note_item" ADD CONSTRAINT "delivery_note_item_return_against_item_id_fkey" FOREIGN KEY ("return_against_item_id") REFERENCES "delivery_note_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice" ADD CONSTRAINT "sales_invoice_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_item" ADD CONSTRAINT "sales_invoice_item_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "sales_invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_item" ADD CONSTRAINT "sales_invoice_item_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_item" ADD CONSTRAINT "sales_invoice_item_sales_order_item_id_fkey" FOREIGN KEY ("sales_order_item_id") REFERENCES "sales_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_item" ADD CONSTRAINT "sales_invoice_item_delivery_note_item_id_fkey" FOREIGN KEY ("delivery_note_item_id") REFERENCES "delivery_note_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_entry" ADD CONSTRAINT "payment_entry_mode_of_payment_id_fkey" FOREIGN KEY ("mode_of_payment_id") REFERENCES "mode_of_payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───── Ràng buộc nghiệp vụ Prisma không biểu diễn được (thêm tay) ─────

-- docstatus: 0 Draft / 1 Submitted / 2 Cancelled
ALTER TABLE "stock_entry"      ADD CONSTRAINT "stock_entry_docstatus_check"      CHECK ("docstatus" IN (0, 1, 2));
ALTER TABLE "purchase_order"   ADD CONSTRAINT "purchase_order_docstatus_check"   CHECK ("docstatus" IN (0, 1, 2));
ALTER TABLE "purchase_receipt" ADD CONSTRAINT "purchase_receipt_docstatus_check" CHECK ("docstatus" IN (0, 1, 2));
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_docstatus_check" CHECK ("docstatus" IN (0, 1, 2));
ALTER TABLE "sales_order"      ADD CONSTRAINT "sales_order_docstatus_check"      CHECK ("docstatus" IN (0, 1, 2));
ALTER TABLE "delivery_note"    ADD CONSTRAINT "delivery_note_docstatus_check"    CHECK ("docstatus" IN (0, 1, 2));
ALTER TABLE "sales_invoice"    ADD CONSTRAINT "sales_invoice_docstatus_check"    CHECK ("docstatus" IN (0, 1, 2));
ALTER TABLE "payment_entry"    ADD CONSTRAINT "payment_entry_docstatus_check"    CHECK ("docstatus" IN (0, 1, 2));

-- Chặn tồn âm ở tầng DB (lớp bảo vệ thứ 2, service vẫn phải kiểm tra trước)
ALTER TABLE "bin" ADD CONSTRAINT "bin_actual_qty_non_negative" CHECK ("actual_qty" >= 0);

-- Số tiền thanh toán phải dương
ALTER TABLE "payment_entry" ADD CONSTRAINT "payment_entry_paid_amount_positive" CHECK ("paid_amount" > 0);

-- Return phải trỏ chứng từ gốc và ngược lại
ALTER TABLE "purchase_receipt" ADD CONSTRAINT "purchase_receipt_return_against_check"
  CHECK (("is_return" AND "return_against" IS NOT NULL) OR (NOT "is_return" AND "return_against" IS NULL));
ALTER TABLE "delivery_note" ADD CONSTRAINT "delivery_note_return_against_check"
  CHECK (("is_return" AND "return_against" IS NOT NULL) OR (NOT "is_return" AND "return_against" IS NULL));

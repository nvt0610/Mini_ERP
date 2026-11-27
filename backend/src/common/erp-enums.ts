/**
 * Loại / trạng thái chứng từ — giá trị giữ nguyên chữ ERPNext, dùng thẳng ở DB, API và FE.
 * DB lưu dạng text + CHECK (migration `erpnext_text_enums`); thêm giá trị mới phải sửa cả CHECK.
 * Danh sách theo docs/MiniERP_Schema.md và Overview mục 9 (quyết định 5).
 */

export const StockEntryType = {
  MATERIAL_RECEIPT: 'Material Receipt',
  MATERIAL_ISSUE: 'Material Issue',
  MATERIAL_TRANSFER: 'Material Transfer',
} as const;
export type StockEntryType =
  (typeof StockEntryType)[keyof typeof StockEntryType];

export const StockVoucherType = {
  PURCHASE_RECEIPT: 'Purchase Receipt',
  DELIVERY_NOTE: 'Delivery Note',
  STOCK_ENTRY: 'Stock Entry',
} as const;
export type StockVoucherType =
  (typeof StockVoucherType)[keyof typeof StockVoucherType];

export const PurchaseOrderStatus = {
  DRAFT: 'Draft',
  TO_RECEIVE_AND_BILL: 'To Receive and Bill',
  TO_BILL: 'To Bill',
  TO_RECEIVE: 'To Receive',
  COMPLETED: 'Completed',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
} as const;
export type PurchaseOrderStatus =
  (typeof PurchaseOrderStatus)[keyof typeof PurchaseOrderStatus];

export const SalesOrderStatus = {
  DRAFT: 'Draft',
  TO_DELIVER_AND_BILL: 'To Deliver and Bill',
  TO_BILL: 'To Bill',
  TO_DELIVER: 'To Deliver',
  COMPLETED: 'Completed',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
} as const;
export type SalesOrderStatus =
  (typeof SalesOrderStatus)[keyof typeof SalesOrderStatus];

/** Purchase Receipt và Delivery Note dùng chung. */
export const StockDocStatus = {
  DRAFT: 'Draft',
  TO_BILL: 'To Bill',
  COMPLETED: 'Completed',
  RETURN: 'Return',
  RETURN_ISSUED: 'Return Issued',
  CANCELLED: 'Cancelled',
} as const;
export type StockDocStatus =
  (typeof StockDocStatus)[keyof typeof StockDocStatus];

/** Purchase Invoice và Sales Invoice dùng chung. */
export const InvoiceStatus = {
  DRAFT: 'Draft',
  UNPAID: 'Unpaid',
  PARTLY_PAID: 'Partly Paid',
  PAID: 'Paid',
  OVERDUE: 'Overdue',
  CANCELLED: 'Cancelled',
} as const;
export type InvoiceStatus = (typeof InvoiceStatus)[keyof typeof InvoiceStatus];

export const PaymentType = { RECEIVE: 'Receive', PAY: 'Pay' } as const;
export type PaymentType = (typeof PaymentType)[keyof typeof PaymentType];

export const PartyType = {
  CUSTOMER: 'Customer',
  SUPPLIER: 'Supplier',
} as const;
export type PartyType = (typeof PartyType)[keyof typeof PartyType];

export const InvoiceDoctype = {
  SALES_INVOICE: 'Sales Invoice',
  PURCHASE_INVOICE: 'Purchase Invoice',
} as const;
export type InvoiceDoctype =
  (typeof InvoiceDoctype)[keyof typeof InvoiceDoctype];

/** Danh sách giá trị cho Swagger (`enum: values(X)`) và validate (`@IsIn(values(X))`). */
export const values = <T extends Record<string, string>>(e: T) =>
  Object.values(e) as T[keyof T][];

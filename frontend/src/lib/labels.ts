// Một bảng nhãn + tone duy nhất. Giá trị gửi API giữ nguyên chữ ERPNext; chỉ đổi phần hiển thị.
import type { Role, S } from '@/api/types'

export type Tone = 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'purple' | 'strong'

export interface ILabel {
  label: string
  tone: Tone
}

export const STATUS: Record<string, ILabel> = {
  Draft: { label: 'Nháp', tone: 'neutral' },
  Cancelled: { label: 'Đã huỷ', tone: 'danger' },
  'To Receive and Bill': { label: 'Chờ nhận & lập HĐ', tone: 'warning' },
  'To Deliver and Bill': { label: 'Chờ giao & lập HĐ', tone: 'warning' },
  'To Receive': { label: 'Chờ nhận hàng', tone: 'warning' },
  'To Deliver': { label: 'Chờ giao hàng', tone: 'warning' },
  'To Bill': { label: 'Chờ lập hoá đơn', tone: 'info' },
  Completed: { label: 'Hoàn tất', tone: 'success' },
  Closed: { label: 'Đã đóng', tone: 'strong' },
  Return: { label: 'Phiếu trả', tone: 'purple' },
  'Return Issued': { label: 'Đã trả hàng', tone: 'purple' },
  Unpaid: { label: 'Chưa thanh toán', tone: 'warning' },
  'Partly Paid': { label: 'Trả một phần', tone: 'info' },
  Paid: { label: 'Đã thanh toán', tone: 'success' },
  Overdue: { label: 'Quá hạn', tone: 'danger' },
}

export const DOCSTATUS: Record<number, ILabel> = {
  0: { label: 'Nháp', tone: 'neutral' },
  1: { label: 'Đã duyệt', tone: 'success' },
  2: { label: 'Đã huỷ', tone: 'danger' },
}

export const STOCK_ENTRY_TYPE: Record<S['StockEntryType'], ILabel> = {
  'Material Receipt': { label: 'Nhập kho', tone: 'success' },
  'Material Issue': { label: 'Xuất kho', tone: 'warning' },
  'Material Transfer': { label: 'Chuyển kho', tone: 'info' },
}

export const PAYMENT_TYPE: Record<S['PaymentType'], ILabel> = {
  Receive: { label: 'Phiếu thu', tone: 'success' },
  Pay: { label: 'Phiếu chi', tone: 'warning' },
}

export const NOTIFICATION_KIND: Record<S['NotificationKind'], ILabel> = {
  STOCK_LOW: { label: 'Tồn thấp', tone: 'warning' },
  INVOICE_OVERDUE: { label: 'Hoá đơn quá hạn', tone: 'danger' },
  DATA_INTEGRITY: { label: 'Lệch dữ liệu', tone: 'purple' },
}

export const VOUCHER_TYPE: Record<S['StockVoucherType'], string> = {
  'Purchase Receipt': 'Phiếu nhập',
  'Delivery Note': 'Phiếu xuất',
  'Stock Entry': 'Phiếu kho',
}

export const ROLE: Record<Role, string> = {
  ADMIN: 'Quản trị',
  STOCK: 'Kho',
  SALES: 'Bán hàng',
  PURCHASE: 'Mua hàng',
}

/** Doctype ERPNext → route FE (khối Liên kết, sổ kho, thông báo). */
export const DOCTYPE_ROUTE: Record<string, string> = {
  'Purchase Order': '/purchase-orders',
  'Purchase Receipt': '/purchase-receipts',
  'Purchase Invoice': '/purchase-invoices',
  'Sales Order': '/sales-orders',
  'Delivery Note': '/delivery-notes',
  'Sales Invoice': '/sales-invoices',
  'Payment Entry': '/payment-entries',
  'Stock Entry': '/stock-entries',
}

export const DOCTYPE_LABEL: Record<string, string> = {
  'Purchase Order': 'Đơn mua',
  'Purchase Receipt': 'Phiếu nhập',
  'Purchase Invoice': 'Hoá đơn mua',
  'Sales Order': 'Đơn bán',
  'Delivery Note': 'Phiếu xuất',
  'Sales Invoice': 'Hoá đơn bán',
  'Payment Entry': 'Phiếu thu/chi',
  'Stock Entry': 'Phiếu kho',
}

export function statusLabel(s: string | null | undefined): ILabel {
  return (s && STATUS[s]) || { label: s ?? '—', tone: 'neutral' }
}

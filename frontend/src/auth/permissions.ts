// Ma trận quyền FE — chép từ docs/MiniERP_Roles.md mục 4 (nguồn sự thật) và Frontend_Pages mục 5.
// FE ẩn/hiện chỉ là UX; backend luôn kiểm lại. Đổi quyền backend → sửa file này + Roles.md cùng lúc.
import type { Role } from '@/api/types'

export type Perm =
  | 'item' // Item, Item Group, UOM, Warehouse
  | 'customer'
  | 'supplier'
  | 'mode-of-payment'
  | 'user'
  | 'purchase-order'
  | 'purchase-receipt'
  | 'purchase-invoice'
  | 'sales-order'
  | 'delivery-note'
  | 'sales-invoice'
  | 'payment-receive'
  | 'payment-pay'
  | 'payment-entry' // trang P11: thấy nếu có thu HOẶC chi
  | 'stock-entry'
  | 'stock-balance'
  | 'stock-ledger'
  | 'receivable'
  | 'payable'
  | 'sales-register'
  | 'purchase-register'
  | 'integrity'
  | 'common' // trang chủ, thông báo, tài khoản

export type Action = 'read' | 'write'

const ALL: Role[] = ['ADMIN', 'STOCK', 'SALES', 'PURCHASE']
const A: Role[] = ['ADMIN']
const AK: Role[] = ['ADMIN', 'STOCK']
const AB: Role[] = ['ADMIN', 'SALES']
const AM: Role[] = ['ADMIN', 'PURCHASE']
const ABM: Role[] = ['ADMIN', 'SALES', 'PURCHASE']
const AKM: Role[] = ['ADMIN', 'STOCK', 'PURCHASE']
const AKB: Role[] = ['ADMIN', 'STOCK', 'SALES']

export const MATRIX: Record<Perm, Record<Action, Role[]>> = {
  common: { read: ALL, write: ALL },
  item: { read: ALL, write: AK },
  customer: { read: ALL, write: AB },
  supplier: { read: ALL, write: AM },
  'mode-of-payment': { read: ALL, write: A },
  user: { read: A, write: A },
  'purchase-order': { read: AKM, write: AM },
  'purchase-receipt': { read: AKM, write: AM },
  'purchase-invoice': { read: AM, write: AM },
  'sales-order': { read: AKB, write: AB },
  'delivery-note': { read: AKB, write: AB },
  'sales-invoice': { read: AB, write: AB },
  'payment-receive': { read: AB, write: AB },
  'payment-pay': { read: AM, write: AM },
  'payment-entry': { read: ABM, write: ABM },
  'stock-entry': { read: AK, write: AK },
  'stock-balance': { read: ALL, write: [] },
  'stock-ledger': { read: AK, write: [] },
  receivable: { read: AB, write: A },
  payable: { read: AM, write: A },
  'sales-register': { read: AB, write: [] },
  'purchase-register': { read: AM, write: [] },
  integrity: { read: A, write: A },
}

export function can(roles: readonly Role[] | undefined, perm: Perm, action: Action = 'read'): boolean {
  if (!roles?.length) return false
  if (roles.includes('ADMIN')) return true
  return MATRIX[perm][action].some((r) => roles.includes(r))
}

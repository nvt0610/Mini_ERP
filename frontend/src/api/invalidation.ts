// Sau mutation của một resource → làm mới thêm các resource liên quan (backend tính status, per_*, tồn, nợ).
const STOCK = ['stock-balance', 'stock-ledger']

export const RELATED: Record<string, string[]> = {
  'purchase-orders': ['purchase-receipts', 'purchase-invoices'],
  'purchase-receipts': ['purchase-orders', 'purchase-invoices', ...STOCK],
  'purchase-invoices': ['purchase-orders', 'purchase-receipts', 'payment-entries', 'payable', 'purchase-register'],
  'sales-orders': ['delivery-notes', 'sales-invoices'],
  'delivery-notes': ['sales-orders', 'sales-invoices', ...STOCK],
  'sales-invoices': ['sales-orders', 'delivery-notes', 'payment-entries', 'receivable', 'sales-register'],
  'payment-entries': ['sales-invoices', 'purchase-invoices', 'receivable', 'payable', 'sales-register', 'purchase-register'],
  'stock-entries': STOCK,
  items: ['stock-balance'],
  users: ['me'],
}

import { resource } from '@/api/resource'
import type { ListQuery, S } from '@/api/types'

export const purchaseOrders = resource<S['PurchaseOrderView'], ListQuery<'/api/purchase-orders'>, S['PurchaseOrderDto']>(
  '/api/purchase-orders',
  { key: 'purchase-orders', update: 'PUT' },
)
export const purchaseReceipts = resource<
  S['PurchaseReceiptView'],
  ListQuery<'/api/purchase-receipts'>,
  S['PurchaseReceiptDto']
>('/api/purchase-receipts', { key: 'purchase-receipts', update: 'PUT' })
export const purchaseInvoices = resource<
  S['PurchaseInvoiceView'],
  ListQuery<'/api/purchase-invoices'>,
  S['PurchaseInvoiceDto']
>('/api/purchase-invoices', { key: 'purchase-invoices', update: 'PUT' })

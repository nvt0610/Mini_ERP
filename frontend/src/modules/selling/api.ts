import { resource } from '@/api/resource'
import type { ListQuery, S } from '@/api/types'

export const salesOrders = resource<S['SalesOrderView'], ListQuery<'/api/sales-orders'>, S['SalesOrderDto']>(
  '/api/sales-orders',
  { key: 'sales-orders', update: 'PUT' },
)
export const deliveryNotes = resource<S['DeliveryNoteView'], ListQuery<'/api/delivery-notes'>, S['DeliveryNoteDto']>(
  '/api/delivery-notes',
  { key: 'delivery-notes', update: 'PUT' },
)
export const salesInvoices = resource<S['SalesInvoiceView'], ListQuery<'/api/sales-invoices'>, S['SalesInvoiceDto']>(
  '/api/sales-invoices',
  { key: 'sales-invoices', update: 'PUT' },
)

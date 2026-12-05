import { Link } from 'react-router'
import type { S } from '@/api/types'
import {
  dateCol,
  lineCols,
  moneyCol,
  nameCol,
  progressCol,
  qtyCol,
  sourceCol,
  statusCol,
  textCol,
} from '@/components/erp/doc/columns'
import type { IDocConfig } from '@/components/erp/doc/types'
import { DateText, Money, Progress } from '@/components/erp/format'
import { customerLink } from '@/modules/master/api'
import { deliveryNotes, salesInvoices, salesOrders } from './api'

type SO = S['SalesOrderView']
type DN = S['DeliveryNoteView']
type SINV = S['SalesInvoiceView']
type SrcRef = { parent: { id: string; name: string } } | null

const customerParty = { key: 'customer_id' as const, label: 'Khách hàng', source: customerLink }

export const soConfig: IDocConfig<SO, SO['items'][number]> = {
  path: '/sales-orders',
  title: 'Đơn bán hàng',
  singular: 'Đơn bán hàng',
  perm: 'sales-order',
  resource: salesOrders,
  party: customerParty,
  statuses: ['Draft', 'To Deliver and Bill', 'To Deliver', 'To Bill', 'Completed', 'Closed', 'Cancelled'],
  columns: [
    nameCol(),
    textCol('customer', 'Khách hàng', (r) => r.customer.customer_name),
    dateCol('Ngày', (r) => r.posting_date),
    dateCol('Ngày giao', (r) => r.delivery_date),
    moneyCol('Tổng tiền', (r) => r.grand_total),
    progressCol('Đã giao', (r) => r.per_delivered),
    progressCol('Đã lập HĐ', (r) => r.per_billed),
    statusCol(),
  ],
  fields: (d) => [
    { label: 'Khách hàng', value: d.customer.customer_name },
    { label: 'Ngày', value: <DateText value={d.posting_date} /> },
    { label: 'Ngày giao', value: <DateText value={d.delivery_date} /> },
    { label: 'Tổng tiền', value: <Money value={d.grand_total} /> },
    { label: 'Đã giao', value: <Progress value={d.per_delivered} /> },
    { label: 'Đã lập hoá đơn', value: <Progress value={d.per_billed} /> },
  ],
  items: (d) => d.items,
  itemColumns: [
    ...lineCols<SO['items'][number]>({ warehouse: true }),
    qtyCol('Đã giao', (r) => r.delivered_qty),
    qtyCol('Đã lập HĐ', (r) => r.billed_qty),
    qtyCol('Khách trả', (r) => r.returned_qty),
  ],
  connections: true,
}

export const dnConfig: IDocConfig<DN, DN['items'][number]> = {
  path: '/delivery-notes',
  title: 'Phiếu xuất hàng',
  singular: 'Phiếu xuất hàng',
  perm: 'delivery-note',
  resource: deliveryNotes,
  party: customerParty,
  statuses: ['Draft', 'To Bill', 'Completed', 'Return', 'Return Issued', 'Cancelled'],
  tabs: {
    key: 'is_return',
    items: [
      { value: 'false', label: 'Phiếu xuất' },
      { value: 'true', label: 'Khách trả hàng' },
    ],
  },
  columns: [
    nameCol(),
    textCol('customer', 'Khách hàng', (r) => r.customer.customer_name),
    dateCol('Ngày', (r) => r.posting_date),
    moneyCol('Tổng tiền', (r) => r.grand_total),
    progressCol('Đã lập HĐ', (r) => r.per_billed),
    progressCol('Khách trả', (r) => r.per_returned),
    statusCol(),
  ],
  fields: (d) => [
    { label: 'Khách hàng', value: d.customer.customer_name },
    { label: 'Ngày', value: <DateText value={d.posting_date} /> },
    { label: 'Tổng tiền', value: <Money value={d.grand_total} /> },
    { label: 'Loại', value: d.is_return ? 'Khách trả hàng' : 'Phiếu xuất' },
    ...(d.is_return && d.return_against
      ? [
          {
            label: 'Trả cho phiếu',
            value: (
              <Link className="text-primary hover:underline" to={`/delivery-notes/${d.return_against}`}>
                {(d.return_against_doc as { name?: string } | null)?.name ?? 'Phiếu gốc'}
              </Link>
            ),
          },
        ]
      : []),
    { label: 'Đã lập hoá đơn', value: <Progress value={d.per_billed} /> },
    { label: 'Khách trả', value: <Progress value={d.per_returned} /> },
  ],
  items: (d) => d.items,
  itemColumns: [
    ...lineCols<DN['items'][number]>({ warehouse: true }),
    sourceCol('Từ đơn bán', (r) => r.sales_order_item as SrcRef, '/sales-orders'),
    qtyCol('Đã lập HĐ', (r) => r.billed_qty),
    qtyCol('Khách trả', (r) => r.returned_qty),
  ],
  connections: true,
}

export const sinvConfig: IDocConfig<SINV, SINV['items'][number]> = {
  path: '/sales-invoices',
  title: 'Hoá đơn bán',
  singular: 'Hoá đơn bán',
  perm: 'sales-invoice',
  resource: salesInvoices,
  party: customerParty,
  statuses: ['Draft', 'Unpaid', 'Partly Paid', 'Overdue', 'Paid', 'Cancelled'],
  columns: [
    nameCol(),
    textCol('customer', 'Khách hàng', (r) => r.customer.customer_name),
    dateCol('Ngày', (r) => r.posting_date),
    dateCol('Hạn thanh toán', (r) => r.due_date),
    moneyCol('Tổng tiền', (r) => r.grand_total),
    moneyCol('Còn nợ', (r) => r.outstanding_amount),
    statusCol(),
  ],
  fields: (d) => [
    { label: 'Khách hàng', value: d.customer.customer_name },
    { label: 'Ngày', value: <DateText value={d.posting_date} /> },
    { label: 'Hạn thanh toán', value: <DateText value={d.due_date} /> },
    { label: 'Tổng tiền', value: <Money value={d.grand_total} /> },
    { label: 'Còn nợ', value: <Money value={d.outstanding_amount} className="text-base font-semibold" /> },
  ],
  items: (d) => d.items,
  itemColumns: [
    ...lineCols<SINV['items'][number]>(),
    sourceCol('Từ phiếu xuất', (r) => r.delivery_note_item as SrcRef, '/delivery-notes'),
    sourceCol('Từ đơn bán', (r) => r.sales_order_item as SrcRef, '/sales-orders'),
  ],
  connections: true,
}

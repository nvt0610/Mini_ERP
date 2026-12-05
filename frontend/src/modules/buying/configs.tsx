import type { S } from '@/api/types'
import { DateText, Money, Progress } from '@/components/erp/format'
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
import { supplierLink } from '@/modules/master/api'
import { purchaseInvoices, purchaseOrders, purchaseReceipts } from './api'
import { Link } from 'react-router'

type PO = S['PurchaseOrderView']
type PR = S['PurchaseReceiptView']
type PINV = S['PurchaseInvoiceView']
type SrcRef = { parent: { id: string; name: string } } | null

const supplierParty = { key: 'supplier_id' as const, label: 'Nhà cung cấp', source: supplierLink }
const supplierField = { field: 'supplier_id' as const, label: 'Nhà cung cấp', source: supplierLink }
const lines = (n: number) => `${n} dòng hàng`

export const poConfig: IDocConfig<PO, PO['items'][number]> = {
  path: '/purchase-orders',
  title: 'Đơn mua hàng',
  singular: 'Đơn mua hàng',
  perm: 'purchase-order',
  resource: purchaseOrders,
  party: supplierParty,
  statuses: ['Draft', 'To Receive and Bill', 'To Receive', 'To Bill', 'Completed', 'Closed', 'Cancelled'],
  columns: [
    nameCol(),
    textCol('supplier', 'Nhà cung cấp', (r) => r.supplier.supplier_name),
    dateCol('Ngày', (r) => r.posting_date),
    dateCol('Dự kiến nhận', (r) => r.schedule_date),
    moneyCol('Tổng tiền', (r) => r.grand_total),
    progressCol('Đã nhận', (r) => r.per_received),
    progressCol('Đã lập HĐ', (r) => r.per_billed),
    statusCol(),
  ],
  fields: (d) => [
    { label: 'Nhà cung cấp', value: d.supplier.supplier_name },
    { label: 'Ngày', value: <DateText value={d.posting_date} /> },
    { label: 'Dự kiến nhận', value: <DateText value={d.schedule_date} /> },
    { label: 'Tổng tiền', value: <Money value={d.grand_total} /> },
    { label: 'Đã nhận', value: <Progress value={d.per_received} /> },
    { label: 'Đã lập hoá đơn', value: <Progress value={d.per_billed} /> },
  ],
  items: (d) => d.items,
  itemColumns: [
    ...lineCols<PO['items'][number]>({ warehouse: true }),
    qtyCol('Đã nhận', (r) => r.received_qty),
    qtyCol('Đã lập HĐ', (r) => r.billed_qty),
    qtyCol('Đã trả', (r) => r.returned_qty),
  ],
  connections: true,
  form: {
    party: supplierField,
    date: { field: 'schedule_date', label: 'Dự kiến nhận hàng' },
    line: { warehouse: true, rate: 'buying' },
  },
  actions: {
    closable: true,
    submitHint: (d) => `Đơn ${d.name} (${lines(d.items.length)}) sẽ chờ nhận hàng và lập hoá đơn. Sau khi Submit không sửa được.`,
    next: [
      {
        label: 'Tạo phiếu nhập',
        show: (d) => ['To Receive and Bill', 'To Receive'].includes(d.status ?? ''),
        endpoint: (id) => `/api/purchase-receipts/from-purchase-order/${id}`,
        to: '/purchase-receipts',
        invalidate: 'purchase-receipts',
      },
    ],
  },
}

export const prConfig: IDocConfig<PR, PR['items'][number]> = {
  path: '/purchase-receipts',
  title: 'Phiếu nhập hàng',
  singular: 'Phiếu nhập hàng',
  perm: 'purchase-receipt',
  resource: purchaseReceipts,
  party: supplierParty,
  statuses: ['Draft', 'To Bill', 'Completed', 'Return', 'Return Issued', 'Cancelled'],
  tabs: {
    key: 'is_return',
    items: [
      { value: 'false', label: 'Phiếu nhập' },
      { value: 'true', label: 'Phiếu trả NCC' },
    ],
  },
  columns: [
    nameCol(),
    textCol('supplier', 'Nhà cung cấp', (r) => r.supplier.supplier_name),
    dateCol('Ngày', (r) => r.posting_date),
    moneyCol('Tổng tiền', (r) => r.grand_total),
    progressCol('Đã lập HĐ', (r) => r.per_billed),
    progressCol('Đã trả', (r) => r.per_returned),
    statusCol(),
  ],
  fields: (d) => [
    { label: 'Nhà cung cấp', value: d.supplier.supplier_name },
    { label: 'Ngày', value: <DateText value={d.posting_date} /> },
    { label: 'Tổng tiền', value: <Money value={d.grand_total} /> },
    { label: 'Loại', value: d.is_return ? 'Phiếu trả NCC' : 'Phiếu nhập' },
    ...(d.is_return && d.return_against
      ? [
          {
            label: 'Trả cho phiếu',
            value: (
              <Link className="text-primary hover:underline" to={`/purchase-receipts/${d.return_against}`}>
                {(d.return_against_doc as { name?: string } | null)?.name ?? 'Phiếu gốc'}
              </Link>
            ),
          },
        ]
      : []),
    // Phiếu trả không có tiến độ lập HĐ / trả.
    ...(d.is_return
      ? []
      : [
          { label: 'Đã lập hoá đơn', value: <Progress value={d.per_billed} /> },
          { label: 'Đã trả', value: <Progress value={d.per_returned} /> },
        ]),
  ],
  items: (d) => d.items,
  itemColumns: [
    ...lineCols<PR['items'][number]>({ warehouse: true }),
    sourceCol('Từ đơn mua', (r) => r.purchase_order_item as SrcRef, '/purchase-orders'),
    qtyCol('Đã lập HĐ', (r) => r.billed_qty),
    qtyCol('Đã trả', (r) => r.returned_qty),
  ],
  connections: true,
  form: {
    party: supplierField,
    line: { warehouse: true, rate: 'buying', source: { field: 'purchase_order_item_id', view: 'purchase_order_item', label: 'từ' } },
  },
  editable: (d) => !d.is_return,
  actions: {
    makeReturn: true,
    submitHint: (d) =>
      d.is_return
        ? `Xuất trả ${lines(d.items.length)} cho nhà cung cấp — tồn kho sẽ giảm.`
        : `Nhập kho ${lines(d.items.length)} — tồn kho và giá vốn sẽ cập nhật.`,
    next: [
      {
        label: 'Tạo hoá đơn mua',
        show: (d) => !d.is_return && d.status === 'To Bill',
        endpoint: (id) => `/api/purchase-invoices/from-purchase-receipt/${id}`,
        to: '/purchase-invoices',
        invalidate: 'purchase-invoices',
      },
    ],
  },
}

export const pinvConfig: IDocConfig<PINV, PINV['items'][number]> = {
  path: '/purchase-invoices',
  title: 'Hoá đơn mua',
  singular: 'Hoá đơn mua',
  perm: 'purchase-invoice',
  resource: purchaseInvoices,
  party: supplierParty,
  statuses: ['Draft', 'Unpaid', 'Partly Paid', 'Overdue', 'Paid', 'Cancelled'],
  columns: [
    nameCol(),
    textCol('supplier', 'Nhà cung cấp', (r) => r.supplier.supplier_name),
    dateCol('Ngày', (r) => r.posting_date),
    dateCol('Hạn thanh toán', (r) => r.due_date),
    moneyCol('Tổng tiền', (r) => r.grand_total),
    moneyCol('Còn nợ', (r) => r.outstanding_amount),
    statusCol(),
  ],
  fields: (d) => [
    { label: 'Nhà cung cấp', value: d.supplier.supplier_name },
    { label: 'Ngày', value: <DateText value={d.posting_date} /> },
    { label: 'Hạn thanh toán', value: <DateText value={d.due_date} /> },
    { label: 'Tổng tiền', value: <Money value={d.grand_total} /> },
    { label: 'Còn nợ', value: <Money value={d.outstanding_amount} className="text-base font-semibold" /> },
  ],
  items: (d) => d.items,
  itemColumns: [
    ...lineCols<PINV['items'][number]>(),
    sourceCol('Từ phiếu nhập', (r) => r.purchase_receipt_item as SrcRef, '/purchase-receipts'),
    sourceCol('Từ đơn mua', (r) => r.purchase_order_item as SrcRef, '/purchase-orders'),
  ],
  connections: true,
  form: {
    party: supplierField,
    date: { field: 'due_date', label: 'Hạn thanh toán' },
    line: { rate: 'buying', source: { field: 'purchase_receipt_item_id', view: 'purchase_receipt_item', label: 'từ' } },
  },
  actions: {
    submitHint: (d) => `Ghi nhận công nợ phải trả cho ${d.supplier.supplier_name}.`,
    payment: { doctype: 'Purchase Invoice', label: 'Tạo phiếu chi', perm: 'payment-pay' },
  },
  print: { title: 'Hoá đơn mua hàng' },
}

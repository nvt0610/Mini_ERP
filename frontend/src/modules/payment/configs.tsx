import { Link } from 'react-router'
import type { S } from '@/api/types'
import { LabelBadge } from '@/components/erp/badges'
import { dateCol, docstatusCol, moneyCol, nameCol, textCol } from '@/components/erp/doc/columns'
import type { IDocConfig } from '@/components/erp/doc/types'
import { DateText, Money } from '@/components/erp/format'
import { DOCTYPE_ROUTE, PAYMENT_TYPE } from '@/lib/labels'
import { formatMoney } from '@/lib/decimal'
import { paymentEntries } from './api'
import { PaymentEntryForm } from './PaymentEntryForm'

type PE = S['PaymentEntryView']

export const peConfig: IDocConfig<PE> = {
  path: '/payment-entries',
  title: 'Phiếu thu / chi',
  singular: 'Phiếu thu/chi',
  perm: 'payment-entry',
  resource: paymentEntries,
  // Backend tự lọc loại user được xem; tab chỉ hiện loại có quyền.
  tabs: {
    key: 'payment_type',
    items: [
      { value: undefined, label: 'Tất cả' },
      { value: 'Receive', label: 'Phiếu thu', perm: 'payment-receive' },
      { value: 'Pay', label: 'Phiếu chi', perm: 'payment-pay' },
    ],
  },
  columns: [
    nameCol(),
    textCol('type', 'Loại', (r) => <LabelBadge value={PAYMENT_TYPE[r.payment_type]} />),
    textCol('party', 'Đối tác', (r) => r.party_name ?? '—'),
    textCol('ref', 'Hoá đơn', (r) => r.reference_name ?? '—'),
    textCol('mop', 'Phương thức', (r) => r.mode_of_payment.name),
    moneyCol('Số tiền', (r) => r.paid_amount),
    dateCol('Ngày', (r) => r.posting_date),
    docstatusCol(),
  ],
  fields: (d) => [
    { label: 'Loại', value: <LabelBadge value={PAYMENT_TYPE[d.payment_type]} /> },
    { label: 'Đối tác', value: d.party_name },
    {
      label: 'Hoá đơn',
      value: (
        <Link className="text-primary hover:underline" to={`${DOCTYPE_ROUTE[d.reference_doctype]}/${d.reference_id}`}>
          {d.reference_name ?? d.reference_id}
        </Link>
      ),
    },
    { label: 'Phương thức', value: d.mode_of_payment.name },
    { label: 'Số tiền', value: <Money value={d.paid_amount} className="text-base font-semibold" /> },
    { label: 'Ngày', value: <DateText value={d.posting_date} /> },
    { label: 'Số tham chiếu', value: d.reference_no },
  ],
  connections: true,
  FormComponent: (p) => <PaymentEntryForm config={peConfig} {...p} />,
  print: { title: 'Phiếu thu / chi' },
  actions: {
    submitHint: (d) =>
      `${d.payment_type === 'Receive' ? 'Thu' : 'Chi'} ${formatMoney(d.paid_amount)} cho ${d.reference_name ?? 'hoá đơn'} — công nợ sẽ giảm tương ứng.`,
  },
}

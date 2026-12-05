import { AlertTriangle, ArrowRight, FilePen, HandCoins, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import type { Perm } from '@/auth/permissions'
import { Money, Qty } from '@/components/erp/format'
import { PageHeader } from '@/components/erp/PageHeader'
import { Section } from '@/components/erp/states'
import { Skeleton } from '@/components/ui/skeleton'
import { ROLE } from '@/lib/labels'
import { purchaseInvoices, purchaseOrders, purchaseReceipts } from '@/modules/buying/api'
import { usePayable, useReceivable, paymentEntries } from '@/modules/payment/api'
import { deliveryNotes, salesInvoices, salesOrders } from '@/modules/selling/api'
import { stockEntries, useStockBalance } from '@/modules/stock/api'

// P02 — Phase 1: số liệu chính, mỗi khối theo quyền. Phase 2: "Chờ xử lý", tạo nhanh (frontend-todo mục 5).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ListHook = { useList: (q?: any, enabled?: boolean) => { data?: { total: number }; isLoading: boolean } }
const DRAFTS: { label: string; path: string; perm: Perm; res: ListHook }[] = [
  { label: 'Đơn mua', path: '/purchase-orders', perm: 'purchase-order', res: purchaseOrders },
  { label: 'Phiếu nhập', path: '/purchase-receipts', perm: 'purchase-receipt', res: purchaseReceipts },
  { label: 'Hoá đơn mua', path: '/purchase-invoices', perm: 'purchase-invoice', res: purchaseInvoices },
  { label: 'Đơn bán', path: '/sales-orders', perm: 'sales-order', res: salesOrders },
  { label: 'Phiếu xuất', path: '/delivery-notes', perm: 'delivery-note', res: deliveryNotes },
  { label: 'Hoá đơn bán', path: '/sales-invoices', perm: 'sales-invoice', res: salesInvoices },
  { label: 'Phiếu thu/chi', path: '/payment-entries', perm: 'payment-entry', res: paymentEntries },
  { label: 'Phiếu kho', path: '/stock-entries', perm: 'stock-entry', res: stockEntries },
]

function Stat({ icon, label, value, to, loading }: { icon: ReactNode; label: string; value: ReactNode; to: string; loading?: boolean }) {
  return (
    <Link to={to} className="bg-card hover:border-primary/50 group rounded-xl border p-4 shadow-card transition-colors">
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        {icon}
        {label}
        <ArrowRight className="ml-auto size-4 opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
      <div className="mt-2 text-2xl font-semibold">{loading ? <Skeleton className="h-8 w-28" /> : value}</div>
    </Link>
  )
}

function DraftCount({ d }: { d: (typeof DRAFTS)[number] }) {
  const q = d.res.useList({ docstatus: 0, page_size: 1 })
  return (
    <Link to={`${d.path}?docstatus=0`} className="hover:bg-accent flex items-center justify-between rounded-md px-3 py-2 text-sm">
      <span>{d.label}</span>
      <span className="num font-semibold">{q.isLoading ? '…' : (q.data?.total ?? 0)}</span>
    </Link>
  )
}

export function DashboardPage() {
  const { user, can } = useAuth()
  const recv = useReceivable(undefined, can('receivable'))
  const pay = usePayable(undefined, can('payable'))
  const low = useStockBalance({ below_min: true, page_size: 5 })
  const drafts = DRAFTS.filter((d) => can(d.perm, 'write'))

  return (
    <div className="space-y-(--gap)">
      <PageHeader
        title={`Xin chào, ${user?.full_name ?? ''}`}
        description={user?.roles.map((r) => ROLE[r]).join(' · ')}
      />
      <div className="grid gap-(--gap) sm:grid-cols-2 lg:grid-cols-3">
        <Stat
          icon={<AlertTriangle className="size-4" />}
          label="Mặt hàng dưới mức tối thiểu"
          value={<span className={low.data?.total ? 'text-tone-danger-fg' : undefined}>{low.data?.total ?? 0}</span>}
          to="/stock/balance?below_min=true"
          loading={low.isLoading}
        />
        {can('receivable') && (
          <Stat
            icon={<HandCoins className="size-4" />}
            label="Phải thu khách hàng"
            value={<Money value={recv.data?.total.outstanding} />}
            to="/accounts/receivable"
            loading={recv.isLoading}
          />
        )}
        {can('payable') && (
          <Stat
            icon={<Wallet className="size-4" />}
            label="Phải trả nhà cung cấp"
            value={<Money value={pay.data?.total.outstanding} />}
            to="/accounts/payable"
            loading={pay.isLoading}
          />
        )}
      </div>
      <div className="grid gap-(--gap) lg:grid-cols-2">
        {drafts.length > 0 && (
          <Section title={<span className="flex items-center gap-2"><FilePen className="size-4" /> Chứng từ nháp của bạn</span>}>
            <div className="-mx-3 grid sm:grid-cols-2">
              {drafts.map((d) => (
                <DraftCount key={d.path} d={d} />
              ))}
            </div>
          </Section>
        )}
        <Section
          title="Tồn kho thấp"
          actions={
            <Link to="/stock/balance?below_min=true" className="text-primary text-sm hover:underline">
              Xem tất cả
            </Link>
          }
        >
          {low.data?.data.length ? (
            <ul className="divide-y">
              {low.data.data.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{b.item.item_code}</span> · {b.warehouse.name}
                  </span>
                  <span className="text-tone-danger-fg shrink-0">
                    <Qty value={b.actual_qty} /> / <Qty value={b.min_qty} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">{low.isLoading ? 'Đang tải…' : 'Không có mặt hàng nào dưới mức tối thiểu.'}</p>
          )}
        </Section>
      </div>
    </div>
  )
}

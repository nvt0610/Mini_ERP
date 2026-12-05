import { Link } from 'react-router'
import type { S } from '@/api/types'
import { DOCTYPE_LABEL, DOCTYPE_ROUTE, PAYMENT_TYPE } from '@/lib/labels'
import { DocstatusBadge, StatusBadge } from '../badges'
import { Section } from '../states'

const GROUPS: { key: keyof S['ConnectionsView']; label: string }[] = [
  { key: 'sources', label: 'Chứng từ nguồn' },
  { key: 'targets', label: 'Chứng từ tiếp theo' },
  { key: 'returns', label: 'Phiếu trả' },
  { key: 'payments', label: 'Thanh toán' },
]

/** Khối "Liên kết" — backend đã lọc theo quyền, FE không lọc lại. */
export function Connections({ data, isLoading }: { data: S['ConnectionsView'] | undefined; isLoading: boolean }) {
  const groups = GROUPS.filter((g) => (data?.[g.key].length ?? 0) > 0)
  return (
    <Section title="Liên kết">
      {isLoading ? (
        <p className="text-muted-foreground text-sm">Đang tải…</p>
      ) : groups.length === 0 ? (
        <p className="text-muted-foreground text-sm">Chưa có chứng từ liên quan.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {groups.map((g) => (
            <div key={g.key}>
              <h3 className="text-muted-foreground mb-2 text-xs font-semibold uppercase">{g.label}</h3>
              <ul className="space-y-1.5">
                {data![g.key].map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link to={`${DOCTYPE_ROUTE[d.doctype]}/${d.id}`} className="text-primary truncate hover:underline">
                      <span className="text-muted-foreground">
                        {d.payment_type ? PAYMENT_TYPE[d.payment_type as 'Pay' | 'Receive']?.label : DOCTYPE_LABEL[d.doctype]}
                        {d.is_return ? ' (trả)' : ''} ·{' '}
                      </span>
                      {d.name}
                    </Link>
                    {d.status ? <StatusBadge status={d.status} /> : <DocstatusBadge docstatus={d.docstatus} />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Section>
  )
}

import type { S } from '@/api/types'
import { LabelBadge } from '@/components/erp/badges'
import { dateCol, docstatusCol, lineCols, moneyCol, nameCol, textCol } from '@/components/erp/doc/columns'
import type { IDocConfig } from '@/components/erp/doc/types'
import { SelectFilter } from '@/components/erp/filters'
import { DateText } from '@/components/erp/format'
import { str } from '@/hooks/use-url-query'
import { STOCK_ENTRY_TYPE } from '@/lib/labels'
import { stockEntries } from './api'

type STE = S['StockEntryView']
type Line = STE['items'][number]
const whName = (w: unknown) => (w as { name?: string } | null)?.name ?? '—'

export const steConfig: IDocConfig<STE, Line> = {
  path: '/stock-entries',
  title: 'Phiếu kho',
  singular: 'Phiếu kho',
  perm: 'stock-entry',
  resource: stockEntries,
  extraFilters: (q, set) => (
    <SelectFilter
      placeholder="Loại phiếu"
      value={str(q.stock_entry_type)}
      onChange={(stock_entry_type) => set({ stock_entry_type })}
      options={Object.entries(STOCK_ENTRY_TYPE).map(([value, l]) => ({ value, label: l.label }))}
    />
  ),
  columns: [
    nameCol(),
    textCol('type', 'Loại', (r) => <LabelBadge value={STOCK_ENTRY_TYPE[r.stock_entry_type]} />),
    dateCol('Ngày', (r) => r.posting_date),
    textCol('lines', 'Số dòng', (r) => <span className="num">{r.items.length}</span>),
    docstatusCol(),
  ],
  fields: (d) => [
    { label: 'Loại', value: <LabelBadge value={STOCK_ENTRY_TYPE[d.stock_entry_type]} /> },
    { label: 'Ngày', value: <DateText value={d.posting_date} /> },
    { label: 'Số dòng', value: d.items.length },
  ],
  items: (d) => d.items,
  itemColumns: [
    ...lineCols<Line & { rate?: string }>({ money: false }),
    textCol<Line>('s', 'Kho xuất', (r) => whName(r.s_warehouse)),
    textCol<Line>('t', 'Kho nhập', (r) => whName(r.t_warehouse)),
    moneyCol<Line>('Giá nhập', (r) => r.basic_rate),
  ],
  form: { stockEntry: true, line: {} },
  actions: {
    submitHint: (d) => `${STOCK_ENTRY_TYPE[d.stock_entry_type].label} ${d.items.length} dòng — tồn kho sẽ cập nhật ngay.`,
  },
}

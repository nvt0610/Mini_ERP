// Cột dựng sẵn cho bảng chứng từ — các config chỉ ghép lại.
import type { ColumnDef } from '@tanstack/react-table'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { DocstatusBadge, StatusBadge } from '../badges'
import { DateText, Money, Progress, Qty } from '../format'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Col<T> = ColumnDef<T, any>

export function textCol<T>(id: string, header: string, get: (r: T) => ReactNode, className?: string): Col<T> {
  return { id, header, cell: ({ row }) => get(row.original), meta: { className } }
}

export const nameCol = <T extends { name: string }>(): Col<T> =>
  textCol<T>('name', 'Số', (r) => <span className="text-primary font-medium">{r.name}</span>)

export const dateCol = <T,>(header: string, get: (r: T) => string | null | undefined, time = false): Col<T> =>
  textCol<T>(header, header, (r) => <DateText value={get(r)} time={time} />)

export const moneyCol = <T,>(header: string, get: (r: T) => string | null | undefined): Col<T> => ({
  id: header,
  header,
  cell: ({ row }) => <Money value={get(row.original)} />,
  meta: { align: 'right' },
})

export const qtyCol = <T,>(header: string, get: (r: T) => string | null | undefined): Col<T> => ({
  id: header,
  header,
  cell: ({ row }) => <Qty value={get(row.original)} />,
  meta: { align: 'right' },
})

export const progressCol = <T,>(header: string, get: (r: T) => string): Col<T> =>
  textCol<T>(header, header, (r) => <Progress value={get(r)} />)

export const statusCol = <T extends { status?: string | null; docstatus: number }>(): Col<T> =>
  textCol<T>('status', 'Tình trạng', (r) => (r.status ? <StatusBadge status={r.status} /> : <DocstatusBadge docstatus={r.docstatus} />))

export const docstatusCol = <T extends { docstatus: number }>(): Col<T> =>
  textCol<T>('docstatus', 'Trạng thái', (r) => <DocstatusBadge docstatus={r.docstatus} />)

// ── Dòng hàng
interface ILine {
  idx: number
  item: { item_code: string; item_name: string }
  qty: string
  rate?: string
  amount?: string
  warehouse?: { name: string }
}

export function lineCols<T extends ILine>(opts: { warehouse?: boolean; money?: boolean } = {}): Col<T>[] {
  const cols: Col<T>[] = [
    textCol<T>('idx', '#', (r) => <span className="text-muted-foreground num">{r.idx}</span>, 'w-10'),
    textCol<T>('item', 'Mặt hàng', (r) => (
      <div className="min-w-0">
        <div className="font-medium">{r.item.item_code}</div>
        <div className="text-muted-foreground truncate text-xs">{r.item.item_name}</div>
      </div>
    )),
  ]
  if (opts.warehouse) cols.push(textCol<T>('warehouse', 'Kho', (r) => r.warehouse?.name ?? '—'))
  cols.push(qtyCol<T>('SL', (r) => r.qty))
  if (opts.money !== false) {
    cols.push(moneyCol<T>('Đơn giá', (r) => r.rate))
    cols.push(moneyCol<T>('Thành tiền', (r) => r.amount))
  }
  return cols
}

/** "từ PO-0001" trên dòng hàng (purchase_order_item.parent …). */
export function sourceCol<T>(header: string, get: (r: T) => { parent: { id: string; name: string } } | null | undefined, basePath: string): Col<T> {
  return textCol<T>(header, header, (r) => {
    const src = get(r)
    return src ? (
      <Link to={`${basePath}/${src.parent.id}`} className="text-primary text-xs hover:underline" onClick={(e) => e.stopPropagation()}>
        {src.parent.name}
      </Link>
    ) : (
      <span className="text-muted-foreground">—</span>
    )
  })
}

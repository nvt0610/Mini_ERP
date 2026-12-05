import { formatDate, formatDateTime } from '@/lib/date'
import { dec, formatMoney, formatPercent, formatQty, type DecimalLike } from '@/lib/decimal'
import { cn } from '@/lib/utils'

export function Money({ value, className }: { value: DecimalLike; className?: string }) {
  return <span className={cn('num', dec(value).isNeg() && 'text-tone-danger-fg', className)}>{formatMoney(value)}</span>
}

export function Qty({ value, className }: { value: DecimalLike; className?: string }) {
  return <span className={cn('num', dec(value).isNeg() && 'text-tone-danger-fg', className)}>{formatQty(value)}</span>
}

export function DateText({ value, time }: { value: string | null | undefined; time?: boolean }) {
  if (!value) return <span className="text-muted-foreground">—</span>
  return <span className="num">{time ? formatDateTime(value) : formatDate(value)}</span>
}

/** Thanh tiến độ cho per_received / per_delivered / per_billed (chuỗi 0–100). */
export function Progress({ value }: { value: DecimalLike }) {
  const pct = Math.max(0, Math.min(100, Number(dec(value).toFixed(1))))
  return (
    <div className="flex items-center gap-2">
      <div className="bg-muted h-1.5 w-16 overflow-hidden rounded-full">
        <div
          className={cn('h-full rounded-full', pct >= 100 ? 'bg-tone-success-fg' : 'bg-primary')}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="num text-muted-foreground text-xs">{formatPercent(value)}</span>
    </div>
  )
}

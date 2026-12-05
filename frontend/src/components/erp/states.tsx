import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { isApiError } from '@/api/errors'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export function EmptyState({ title = 'Chưa có dữ liệu', children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="text-muted-foreground flex flex-col items-center justify-center gap-2 py-12 text-center">
      <Inbox className="size-8 opacity-50" />
      <p className="text-sm font-medium">{title}</p>
      {children}
    </div>
  )
}

/** Lỗi API: hiện đủ message (400 trả mảng), nút thử lại. */
export function ErrorAlert({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  if (!error) return null
  const messages = isApiError(error) ? error.messages : [String((error as Error)?.message ?? error)]
  return (
    <div
      role="alert"
      className={cn('bg-tone-danger-bg text-tone-danger-fg border-tone-danger-border rounded-lg border p-3 text-sm', className)}
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <div className="flex-1 space-y-1">
          {messages.length === 1 ? (
            <p>{messages[0]}</p>
          ) : (
            <ul className="list-disc space-y-0.5 pl-4">
              {messages.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          )}
        </div>
        {onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry} className="h-7">
            <RefreshCw className="size-3.5" /> Thử lại
          </Button>
        )}
      </div>
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

export function Section({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('bg-card text-card-foreground rounded-xl border shadow-card', className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {actions}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

/** Lưới nhãn – giá trị cho phần đầu chứng từ. */
export function FieldGrid({ fields }: { fields: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
      {fields.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-muted-foreground text-xs">{f.label}</dt>
          <dd className="mt-0.5 truncate text-sm font-medium">{f.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

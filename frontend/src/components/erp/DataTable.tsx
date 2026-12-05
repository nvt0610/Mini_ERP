import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowData,
} from '@tanstack/react-table'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { EmptyState, ErrorAlert } from './states'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Căn phải cho tiền / số lượng. */
    align?: 'right' | 'center'
    className?: string
  }
}

export interface IDataTableProps<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[]
  data: T[] | undefined
  isLoading?: boolean
  isFetching?: boolean
  error?: unknown
  onRetry?: () => void
  onRowClick?: (row: T) => void
  getRowClassName?: (row: T) => string | undefined
  empty?: ReactNode
  /** Dòng tổng (Register, Tồn kho). */
  footer?: ReactNode
  /** Có thì hiện thanh phân trang (phân trang phía server). */
  pagination?: {
    page: number
    pageSize: number
    total: number
    onChange: (patch: { page?: number; page_size?: number }) => void
  }
}

const PAGE_SIZES = [20, 50, 100] // backend giới hạn page_size ≤ 100

export function DataTable<T>({
  columns,
  data,
  isLoading,
  isFetching,
  error,
  onRetry,
  onRowClick,
  getRowClassName,
  empty,
  footer,
  pagination,
}: IDataTableProps<T>) {
  const table = useReactTable({
    data: data ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
  })
  const cols = table.getVisibleLeafColumns().length

  return (
    <div className="space-y-3">
      {error ? <ErrorAlert error={error} onRetry={onRetry} /> : null}
      <div
        className={cn(
          'bg-card overflow-hidden rounded-xl border shadow-card transition-opacity',
          isFetching && !isLoading && 'opacity-70',
        )}
      >
        <Table>
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((h) => (
                  <TableHead
                    key={h.id}
                    className={cn(
                      h.column.columnDef.meta?.align === 'right' && 'text-right',
                      h.column.columnDef.meta?.align === 'center' && 'text-center',
                      h.column.columnDef.meta?.className,
                    )}
                  >
                    {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: cols }).map((__, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-4 w-full max-w-40" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={cols}>{empty ?? <EmptyState />}</TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  className={cn(onRowClick && 'cursor-pointer', getRowClassName?.(row.original))}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={cn(
                        cell.column.columnDef.meta?.align === 'right' && 'text-right',
                        cell.column.columnDef.meta?.align === 'center' && 'text-center',
                        cell.column.columnDef.meta?.className,
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
          {footer && !isLoading ? <TableFooter>{footer}</TableFooter> : null}
        </Table>
      </div>
      {pagination && <Pager {...pagination} />}
    </div>
  )
}

function Pager({ page, pageSize, total, onChange }: NonNullable<IDataTableProps<unknown>['pagination']>) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 text-sm">
      <span className="num">
        {from}–{to} / {total}
      </span>
      <div className="flex items-center gap-2">
        <Select value={String(pageSize)} onValueChange={(v) => onChange({ page_size: Number(v), page: 1 })}>
          <SelectTrigger size="sm" className="w-auto" aria-label="Số dòng mỗi trang">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n} / trang
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="icon-sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onChange({ page: page - 1 })}
          aria-label="Trang trước"
        >
          <ChevronLeft />
        </Button>
        <span className="num min-w-16 text-center">
          {page} / {pages}
        </span>
        <Button
          size="icon-sm"
          variant="outline"
          disabled={page >= pages}
          onClick={() => onChange({ page: page + 1 })}
          aria-label="Trang sau"
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  )
}

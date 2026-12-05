import { useQuery } from '@tanstack/react-query'
import { Check, ChevronsUpDown, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useDebounce } from '@/hooks/use-debounce'
import { cn } from '@/lib/utils'
import type { IPage } from '@/api/types'
import type { QueryKey } from '@tanstack/react-query'

/** Nguồn dữ liệu cho LinkSelect — tạo bằng linkSource(resource, getLabel). */
export interface ILinkSource<T = unknown> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  listOptions: (q: any) => { queryKey: QueryKey; queryFn?: any }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  detailOptions: (id: string) => { queryKey: QueryKey; queryFn?: any }
  getLabel: (row: T) => string
  /** Có cột disabled → chỉ gợi ý bản ghi đang dùng. */
  hasDisabled?: boolean
}

/**
 * Chọn bản ghi danh mục: tìm theo `q` (debounce), chỉ gợi ý bản ghi đang dùng,
 * nhưng vẫn hiện đúng tên bản ghi đã chọn kể cả khi đã tắt.
 */
export function LinkSelect<T extends { id: string }>({
  source,
  value,
  onChange,
  placeholder = 'Chọn…',
  className,
  clearable = true,
  disabled,
}: {
  source: ILinkSource<T>
  value: string | undefined
  onChange: (id: string | undefined, row?: T) => void
  placeholder?: string
  className?: string
  clearable?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const q = useDebounce(text)
  const list = useQuery({
    ...(source.listOptions({ q: q || undefined, page_size: 20, ...(source.hasDisabled ? { disabled: false } : {}) }) as {
      queryKey: QueryKey
      queryFn: () => Promise<IPage<T>>
    }),
    enabled: open,
  })
  const current = useQuery({
    ...(source.detailOptions(value ?? '') as { queryKey: QueryKey; queryFn: () => Promise<T> }),
    enabled: !!value,
  })
  const label = value ? (current.data ? source.getLabel(current.data) : '…') : placeholder

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn('relative w-56', className)}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            disabled={disabled}
            className={cn('w-full justify-between font-normal', !value && 'text-muted-foreground', clearable && value && 'pr-8')}
          >
            <span className="truncate">{label}</span>
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label="Bỏ chọn"
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-7 -translate-y-1/2"
            onClick={() => onChange(undefined)}
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput value={text} onValueChange={setText} placeholder="Gõ để tìm…" />
          <CommandList>
            {list.isLoading ? (
              <div className="text-muted-foreground p-3 text-sm">Đang tải…</div>
            ) : (
              <CommandEmpty>Không tìm thấy</CommandEmpty>
            )}
            <CommandGroup>
              {list.data?.data.map((row) => (
                <CommandItem
                  key={row.id}
                  value={row.id}
                  onSelect={() => {
                    onChange(row.id, row)
                    setOpen(false)
                  }}
                >
                  <Check className={cn('size-4', row.id === value ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{source.getLabel(row)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

import { Check, ChevronsUpDown, Search, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useDebounce } from '@/hooks/use-debounce'
import { cn } from '@/lib/utils'

export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mb-3 flex flex-wrap items-center gap-2', className)}>{children}</div>
}

/** Ô tìm `q`, debounce 300ms. */
export function SearchFilter({
  value,
  onChange,
  placeholder = 'Tìm…',
}: {
  value: string | undefined
  onChange: (v: string | undefined) => void
  placeholder?: string
}) {
  const [text, setText] = useState(value ?? '')
  const debounced = useDebounce(text)
  useEffect(() => {
    if ((value ?? '') !== debounced) onChange(debounced || undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])
  useEffect(() => setText(value ?? ''), [value])
  return (
    <div className="relative w-full sm:w-64">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="pl-8" />
    </div>
  )
}

export interface IOption {
  value: string
  label: string
}

const ALL = '__all__'

/** Chọn 1 giá trị; "Tất cả" = bỏ lọc. */
export function SelectFilter({
  value,
  onChange,
  options,
  placeholder,
  allLabel = 'Tất cả',
  className,
}: {
  value: string | undefined
  onChange: (v: string | undefined) => void
  options: IOption[]
  placeholder: string
  allLabel?: string
  className?: string
}) {
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : v)}>
      <SelectTrigger className={cn('w-auto min-w-44', className)} aria-label={placeholder}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>
          {placeholder}: {allLabel}
        </SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Chọn nhiều giá trị (status=A&status=B). */
export function MultiSelectFilter({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: string[] | undefined
  onChange: (v: string[]) => void
  options: IOption[]
  placeholder: string
}) {
  const selected = value ?? []
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="justify-between font-normal">
          {placeholder}
          {selected.length > 0 && (
            <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs">{selected.length}</span>
          )}
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="start">
        <Command>
          <CommandList>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem key={o.value} onSelect={() => toggle(o.value)}>
                  <Check className={cn('size-4', selected.includes(o.value) ? 'opacity-100' : 'opacity-0')} />
                  {o.label}
                </CommandItem>
              ))}
            </CommandGroup>
            {selected.length > 0 && (
              <CommandGroup>
                <CommandItem onSelect={() => onChange([])} className="justify-center text-xs">
                  Bỏ chọn
                </CommandItem>
              </CommandGroup>
            )}
            <CommandEmpty>Không có lựa chọn</CommandEmpty>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** from_date / to_date dạng YYYY-MM-DD (ngày VN). */
export function DateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string | undefined
  to: string | undefined
  onChange: (patch: { from_date?: string; to_date?: string }) => void
}) {
  return (
    <div className="flex items-center gap-1">
      <Input
        type="date"
        aria-label="Từ ngày"
        className="w-38"
        value={from ?? ''}
        onChange={(e) => onChange({ from_date: e.target.value || undefined, to_date: to })}
      />
      <span className="text-muted-foreground">–</span>
      <Input
        type="date"
        aria-label="Đến ngày"
        className="w-38"
        value={to ?? ''}
        onChange={(e) => onChange({ from_date: from, to_date: e.target.value || undefined })}
      />
    </div>
  )
}

export function ClearFilters({ onClick, show }: { onClick: () => void; show: boolean }) {
  if (!show) return null
  return (
    <Button variant="ghost" size="sm" onClick={onClick}>
      <X /> Xoá lọc
    </Button>
  )
}

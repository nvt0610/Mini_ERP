import { zodResolver } from '@hookform/resolvers/zod'
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { isApiError } from '@/api/errors'
import type { IPage } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import type { Perm } from '@/auth/permissions'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { str, useUrlQuery } from '@/hooks/use-url-query'
import { isDecimalStr } from '@/lib/decimal'
import { BoolBadge } from './badges'
import { ConfirmDialog } from './ConfirmDialog'
import { DataTable } from './DataTable'
import { FilterBar, SearchFilter, SelectFilter } from './filters'
import { LinkSelect, type ILinkSource } from './LinkSelect'
import { PageHeader } from './PageHeader'
import { ErrorAlert } from './states'

export interface IMasterField {
  name: string
  label: string
  type: 'text' | 'email' | 'decimal' | 'bool' | 'link'
  required?: boolean
  /** Chỉ nhập khi tạo (vd. item_code không sửa được). */
  createOnly?: boolean
  /** Chỉ có khi sửa (vd. disabled). */
  editOnly?: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  source?: ILinkSource<any>
  hint?: string
  /** Số chữ số lẻ tối đa cho 'decimal' (tiền 2, qty 3) — khớp backend. */
  scale?: 2 | 3
  pattern?: { regex: RegExp; message: string }
}

interface IMasterResource<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  useList: (q?: any) => UseQueryResult<IPage<T>>
  useCreate: () => UseMutationResult<T, Error, never>
  useUpdate: () => UseMutationResult<T, Error, { id: string; body: never }>
  useRemove: () => UseMutationResult<void, Error, string>
}

export interface IMasterConfig<T extends { id: string }> {
  title: string
  singular: string
  perm: Perm
  resource: IMasterResource<T>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[]
  fields: IMasterField[]
  /** Có cột disabled → lọc Đang dùng / Đã tắt và gợi ý "Tắt" khi xoá bị 409. */
  hasDisabled?: boolean
  searchPlaceholder?: string
  /** Bộ lọc thêm (vd. nhóm hàng cho Item). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  extraFilters?: { key: string; label: string; source: ILinkSource<any> }[]
  label: (row: T) => string
}


function buildSchema(fields: IMasterField[]) {
  const shape: Record<string, z.ZodType> = {}
  for (const f of fields) {
    if (f.type === 'bool') shape[f.name] = z.boolean()
    else {
      let s = z.string().trim()
      if (f.required) s = s.min(1, `${f.label} là bắt buộc`)
      if (f.type === 'email') s = s.refine((v) => !v || z.email().safeParse(v).success, 'Email không hợp lệ') as never
      if (f.type === 'decimal') {
        const scale = f.scale ?? 2
        s = s.refine((v) => !v || isDecimalStr(v, scale), `${f.label} phải là số ≥ 0, tối đa ${scale} chữ số lẻ`) as never
      }
      if (f.pattern) s = s.refine((v) => !v || f.pattern!.regex.test(v), f.pattern.message) as never
      shape[f.name] = s
    }
  }
  return z.object(shape)
}

/** Chuỗi rỗng → không gửi (backend coi field tuỳ chọn là không đổi). */
function toBody(values: Record<string, unknown>, fields: IMasterField[], mode: 'create' | 'edit') {
  const out: Record<string, unknown> = {}
  for (const f of fields) {
    if ((mode === 'create' && f.editOnly) || (mode === 'edit' && f.createOnly)) continue
    const v = values[f.name]
    if (v === '' || v === undefined) continue
    out[f.name] = v
  }
  return out
}

/** Trang danh mục: danh sách + dialog tạo/sửa + xoá (dùng cho P19–P25). */
export function MasterCrudPage<T extends { id: string }>({ config }: { config: IMasterConfig<T> }) {
  const { can } = useAuth()
  const canWrite = can(config.perm, 'write')
  const { query, page, pageSize, set } = useUrlQuery()
  const disabledFilter = str(query.disabled)
  const list = config.resource.useList({
    ...query,
    page,
    page_size: pageSize,
    // URL: trống = đang dùng, 'true' = đã tắt, 'all' = tất cả
    disabled: config.hasDisabled && disabledFilter !== 'all' ? (disabledFilter ?? 'false') : undefined,
  })
  const remove = config.resource.useRemove()
  const [editing, setEditing] = useState<T | 'new' | null>(null)
  const [deleting, setDeleting] = useState<T | null>(null)

  const columns = useMemo<ColumnDef<T, unknown>[]>(() => {
    const cols = [...config.columns]
    if (config.hasDisabled)
      cols.push({
        id: 'disabled',
        header: 'Trạng thái',
        cell: ({ row }) => (
          <BoolBadge value={!(row.original as { disabled?: boolean }).disabled} yes="Đang dùng" no="Đã tắt" />
        ),
      })
    if (canWrite)
      cols.push({
        id: 'actions',
        header: '',
        meta: { align: 'right', className: 'w-24' },
        cell: ({ row }) => (
          <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button size="icon-sm" variant="ghost" aria-label="Sửa" onClick={() => setEditing(row.original)}>
              <Pencil />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="Xoá" onClick={() => setDeleting(row.original)}>
              <Trash2 className="text-destructive" />
            </Button>
          </div>
        ),
      })
    return cols
  }, [config, canWrite])

  return (
    <>
      <PageHeader
        title={config.title}
        actions={
          canWrite && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Thêm {config.singular.toLowerCase()}
            </Button>
          )
        }
      />
      <FilterBar>
        <SearchFilter value={str(query.q)} onChange={(q) => set({ q })} placeholder={config.searchPlaceholder} />
        {config.extraFilters?.map((f) => (
          <LinkSelect
            key={f.key}
            source={f.source}
            value={str(query[f.key])}
            onChange={(id) => set({ [f.key]: id })}
            placeholder={f.label}
          />
        ))}
        {config.hasDisabled && (
          <SelectFilter
            placeholder="Hiển thị"
            value={disabledFilter === 'all' ? undefined : (disabledFilter ?? 'false')}
            onChange={(v) => set({ disabled: v === undefined ? 'all' : v === 'false' ? undefined : v })}
            options={[
              { value: 'false', label: 'Đang dùng' },
              { value: 'true', label: 'Đã tắt' },
            ]}
            allLabel="Tất cả"
          />
        )}
      </FilterBar>
      <DataTable
        columns={columns}
        data={list.data?.data}
        isLoading={list.isLoading}
        isFetching={list.isFetching}
        error={list.error}
        onRetry={() => list.refetch()}
        onRowClick={canWrite ? (row) => setEditing(row) : undefined}
        pagination={{ page, pageSize, total: list.data?.total ?? 0, onChange: set }}
      />
      {editing && (
        <MasterFormDialog config={config} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá ${config.singular.toLowerCase()} "${deleting ? config.label(deleting) : ''}"?`}
        description="Chỉ xoá được bản ghi chưa dùng trong chứng từ nào. Bản ghi đã dùng thì hãy tắt (disabled)."
        confirmLabel="Xoá"
        destructive
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => toast.success('Đã xoá'),
            onError: (e) =>
              toast.error(e.message, {
                description:
                  isApiError(e) && e.status === 409 && config.hasDisabled
                    ? 'Mở bản ghi và bỏ chọn "Đang dùng" để tắt thay vì xoá.'
                    : undefined,
              }),
          })
        }
      />
    </>
  )
}

function MasterFormDialog<T extends { id: string }>({
  config,
  row,
  onClose,
}: {
  config: IMasterConfig<T>
  row: T | null
  onClose: () => void
}) {
  const mode = row ? 'edit' : 'create'
  const fields = config.fields.filter((f) => (mode === 'create' ? !f.editOnly : true))
  const schema = useMemo(() => buildSchema(fields), [fields])
  const defaults = Object.fromEntries(
    fields.map((f) => {
      const v = row ? (row as Record<string, unknown>)[f.name] : undefined
      if (f.type === 'bool') return [f.name, f.name === 'disabled' ? Boolean(v) : v === undefined ? f.name === 'is_stock_item' : Boolean(v)]
      return [f.name, v === null || v === undefined ? '' : String(v)]
    }),
  )
  const form = useForm<Record<string, unknown>>({ resolver: zodResolver(schema) as never, defaultValues: defaults })
  const create = config.resource.useCreate()
  const update = config.resource.useUpdate()
  const m = mode === 'create' ? create : update

  const onSubmit = form.handleSubmit((values) => {
    const body = toBody(values, fields, mode) as never
    const done = {
      onSuccess: () => {
        toast.success(mode === 'create' ? 'Đã tạo' : 'Đã lưu')
        onClose()
      },
    }
    if (mode === 'create') create.mutate(body, done)
    else update.mutate({ id: row!.id, body }, done)
  })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? `Thêm ${config.singular.toLowerCase()}` : config.label(row!)}</DialogTitle>
          <DialogDescription>{mode === 'create' ? 'Điền thông tin rồi bấm Lưu.' : `Sửa ${config.singular.toLowerCase()}`}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <ErrorAlert error={m.error} />
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => {
              const err = form.formState.errors[f.name]?.message as string | undefined
              const locked = mode === 'edit' && f.createOnly
              const id = `f-${f.name}`
              if (f.type === 'bool')
                return (
                  <Controller
                    key={f.name}
                    control={form.control}
                    name={f.name}
                    render={({ field }) => {
                      // disabled hiển thị ngược thành "Đang dùng" cho dễ hiểu
                      const inverted = f.name === 'disabled'
                      const checked = inverted ? !field.value : Boolean(field.value)
                      return (
                        <label className="flex items-center gap-2 self-end pb-2 text-sm sm:col-span-1">
                          <Checkbox checked={checked} onCheckedChange={(c) => field.onChange(inverted ? !c : !!c)} />
                          {f.label}
                        </label>
                      )
                    }}
                  />
                )
              return (
                <div key={f.name} className={f.type === 'link' || f.name.endsWith('_name') ? 'sm:col-span-2' : undefined}>
                  <Label htmlFor={id} className="mb-1.5">
                    {f.label}
                    {f.required && <span className="text-destructive">*</span>}
                  </Label>
                  {f.type === 'link' ? (
                    <Controller
                      control={form.control}
                      name={f.name}
                      render={({ field }) => (
                        <LinkSelect
                          source={f.source!}
                          value={(field.value as string) || undefined}
                          onChange={(v) => field.onChange(v ?? '')}
                          className="w-full"
                          clearable={!f.required}
                        />
                      )}
                    />
                  ) : (
                    <Input
                      id={id}
                      {...form.register(f.name)}
                      disabled={locked}
                      inputMode={f.type === 'decimal' ? 'decimal' : undefined}
                      type={f.type === 'email' ? 'email' : 'text'}
                      aria-invalid={!!err}
                    />
                  )}
                  {err ? (
                    <p className="text-destructive mt-1 text-xs">{err}</p>
                  ) : f.hint || locked ? (
                    <p className="text-muted-foreground mt-1 text-xs">{locked ? 'Không sửa được sau khi tạo' : f.hint}</p>
                  ) : null}
                </div>
              )
            })}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react'
import { Slot } from 'radix-ui'
import { useEffect, useId, useMemo } from 'react'
import { Controller, useFieldArray, useForm, useWatch, type Control, type FieldErrors } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { useDocSave } from './use-doc-save'
import type { S } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { STOCK_ENTRY_TYPE } from '@/lib/labels'
import { dec } from '@/lib/decimal'
import { cn } from '@/lib/utils'
import { itemLink, warehouseLink } from '@/modules/master/api'
import { useStockBalance } from '@/modules/stock/api'
import { Money, Qty } from '../format'
import { LinkSelect } from '../LinkSelect'
import { PageHeader } from '../PageHeader'
import { ErrorAlert, Section } from '../states'
import {
  buildDocSchema,
  emptyDoc,
  emptyLine,
  estimateTotal,
  fromDoc,
  toDto,
  type IDocValues,
} from './form-values'
import type { AnyDocConfig, IDocBase, IDocFormConfig, IDocFormProps } from './types'

export function Field({
  label,
  error,
  children,
  className,
  hint,
}: {
  label: string
  error?: string
  children: React.ReactNode
  className?: string
  hint?: React.ReactNode
}) {
  // a11y: ô nhập gốc (Input) nhận id + aria-describedby qua Slot; ô chọn tuỳ biến (Controller → LinkSelect/Select)
  // được đặt tên qua role=group + aria-labelledby.
  const id = useId()
  const msg = error ?? hint
  return (
    <div role="group" aria-labelledby={`${id}-label`} className={cn('space-y-1.5', className)}>
      <Label id={`${id}-label`} htmlFor={id}>
        {label}
      </Label>
      <Slot.Root id={id} aria-invalid={error ? true : undefined} aria-describedby={msg ? `${id}-msg` : undefined}>
        {children}
      </Slot.Root>
      {msg ? (
        <p id={`${id}-msg`} className={cn('text-xs', error ? 'text-tone-danger-fg' : 'text-muted-foreground')}>
          {msg}
        </p>
      ) : null}
    </div>
  )
}

/** Form Draft dòng hàng (PO, PR, PINV, SO, DN, SINV, Stock Entry). */
export function DocForm<T extends IDocBase>({
  config,
  doc,
  onDirtyChange,
}: IDocFormProps<T> & { config: AnyDocConfig<T> }) {
  const cfg = config.form!
  const schema = useMemo(() => buildDocSchema(cfg), [cfg])
  const form = useForm<IDocValues>({
    resolver: zodResolver(schema),
    defaultValues: doc ? fromDoc(cfg, doc) : emptyDoc(cfg),
  })
  const { control, handleSubmit, formState, reset, setValue, getValues } = form
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const items = useWatch({ control, name: 'items' })
  const type = useWatch({ control, name: 'stock_entry_type' })
  const { save, pending, error } = useDocSave(config, doc)
  const navigate = useNavigate()

  useEffect(() => onDirtyChange?.(formState.isDirty), [formState.isDirty, onDirtyChange])

  const onSubmit = handleSubmit(async (v) => {
    const r = await save(toDto(cfg, v)).catch(() => null)
    if (r && doc) reset(fromDoc(cfg, r))
  })

  const hasRate = !cfg.stockEntry || type === 'Material Receipt'
  const showMoney = !cfg.stockEntry
  const errs = formState.errors
  const anyLinked = items?.some((l) => l.src_id)

  return (
    <form onSubmit={onSubmit} className="space-y-(--gap)" noValidate>
      <Section>
        <div className="grid gap-(--gap) sm:grid-cols-2 lg:grid-cols-3">
          {cfg.party && (
            <Field label={cfg.party.label} error={errs.party_id?.message}>
              <Controller
                control={control}
                name="party_id"
                render={({ field }) => (
                  <LinkSelect
                    source={cfg.party!.source}
                    value={field.value || undefined}
                    onChange={(id) => field.onChange(id ?? '')}
                    clearable={false}
                    className="w-full"
                    // Đổi đối tác trên chứng từ đã link nguồn sẽ bị backend chặn — khoá luôn cho rõ.
                    disabled={anyLinked}
                  />
                )}
              />
            </Field>
          )}
          {cfg.stockEntry && (
            <Field label="Loại phiếu">
              <Controller
                control={control}
                name="stock_entry_type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(STOCK_ENTRY_TYPE) as S['StockEntryType'][]).map((k) => (
                        <SelectItem key={k} value={k}>
                          {STOCK_ENTRY_TYPE[k].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          )}
          {cfg.date && (
            <Field label={cfg.date.label} hint="Để trống nếu chưa xác định">
              <Input type="date" {...form.register('date')} />
            </Field>
          )}
        </div>
      </Section>

      <Section
        title="Dòng hàng"
        actions={
          <Button type="button" size="sm" variant="outline" onClick={() => append(emptyLine(getValues('items').at(-1)))}>
            <Plus /> Thêm dòng
          </Button>
        }
      >
        <div className="-mx-(--cell-px) overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">#</TableHead>
                <TableHead className="min-w-64">Mặt hàng</TableHead>
                {cfg.line.warehouse && <TableHead className="min-w-44">Kho</TableHead>}
                {cfg.stockEntry && type !== 'Material Receipt' && <TableHead className="min-w-44">Kho xuất</TableHead>}
                {cfg.stockEntry && type !== 'Material Issue' && <TableHead className="min-w-44">Kho nhập</TableHead>}
                <TableHead className="w-32 text-right">Số lượng</TableHead>
                {hasRate && <TableHead className="w-36 text-right">{cfg.stockEntry ? 'Giá nhập' : 'Đơn giá'}</TableHead>}
                {showMoney && <TableHead className="w-36 text-right">Thành tiền</TableHead>}
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {fields.map((f, i) => {
                const line = items?.[i]
                const le = (errs.items as FieldErrors<IDocValues>['items'])?.[i]
                return (
                  <TableRow key={f.id} className="align-top">
                    <TableCell className="text-muted-foreground num pt-4">{i + 1}</TableCell>
                    <TableCell>
                      <Controller
                        control={control}
                        name={`items.${i}.item_id`}
                        render={({ field }) => (
                          <LinkSelect
                            source={itemLink}
                            value={field.value || undefined}
                            clearable={false}
                            className="w-full"
                            disabled={!!line?.src_id}
                            onChange={(id, row) => {
                              field.onChange(id ?? '')
                              if (row && cfg.line.rate && !getValues(`items.${i}.rate`)) {
                                const r = cfg.line.rate === 'buying' ? row.standard_buying_rate : row.standard_selling_rate
                                if (r) setValue(`items.${i}.rate`, dec(r).toString(), { shouldDirty: true })
                              }
                            }}
                          />
                        )}
                      />
                      <LineError msg={le?.item_id?.message} />
                      {line?.src_id && cfg.line.source && (
                        <p className="text-muted-foreground mt-1 text-xs">
                          {cfg.line.source.label} {line.src_name || '…'}
                        </p>
                      )}
                    </TableCell>
                    {cfg.line.warehouse && (
                      <TableCell>
                        <WarehouseCell control={control} name={`items.${i}.warehouse_id`} />
                        <LineError msg={le?.warehouse_id?.message} />
                      </TableCell>
                    )}
                    {cfg.stockEntry && type !== 'Material Receipt' && (
                      <TableCell>
                        <WarehouseCell control={control} name={`items.${i}.s_warehouse_id`} />
                        <LineError msg={le?.s_warehouse_id?.message} />
                      </TableCell>
                    )}
                    {cfg.stockEntry && type !== 'Material Issue' && (
                      <TableCell>
                        <WarehouseCell control={control} name={`items.${i}.t_warehouse_id`} />
                        <LineError msg={le?.t_warehouse_id?.message} />
                      </TableCell>
                    )}
                    <TableCell>
                      <Input className="num text-right" inputMode="decimal" {...form.register(`items.${i}.qty`)} />
                      <LineError msg={le?.qty?.message} />
                      {(cfg.line.stockHint || (cfg.stockEntry && type !== 'Material Receipt')) && (
                        <StockHint
                          itemId={line?.item_id}
                          warehouseId={cfg.stockEntry ? line?.s_warehouse_id : line?.warehouse_id}
                          qty={line?.qty}
                        />
                      )}
                    </TableCell>
                    {hasRate && (
                      <TableCell>
                        <Input
                          className="num text-right"
                          inputMode="decimal"
                          placeholder={cfg.stockEntry ? 'Giá mua chuẩn' : 'Giá chuẩn'}
                          {...form.register(`items.${i}.rate`)}
                        />
                        <LineError msg={le?.rate?.message} />
                      </TableCell>
                    )}
                    {showMoney && (
                      <TableCell className="pt-4 text-right">
                        <Money value={dec(line?.qty).times(dec(line?.rate)).toString()} />
                      </TableCell>
                    )}
                    <TableCell className="pt-2.5">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Xoá dòng ${i + 1}`}
                        disabled={fields.length === 1}
                        onClick={() => remove(i)}
                      >
                        <Trash2 className="text-muted-foreground" />
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
            {showMoney && (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2 + (cfg.line.warehouse ? 1 : 0) + 2} className="text-right font-medium">
                    Tổng (ước tính)
                  </TableCell>
                  <TableCell className="text-right font-semibold">
                    <Money value={estimateTotal(items ?? [])} />
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>
        {errs.items?.root?.message || errs.items?.message ? (
          <p className="text-tone-danger-fg mt-2 text-xs">{errs.items?.root?.message ?? errs.items?.message}</p>
        ) : null}
      </Section>

      <ErrorAlert error={error} />

      <div className="flex justify-end gap-2">
        {doc ? (
          formState.isDirty && (
            <Button type="button" variant="ghost" onClick={() => reset()}>
              Bỏ thay đổi
            </Button>
          )
        ) : (
          <Button type="button" variant="outline" onClick={() => navigate(-1)}>
            Huỷ
          </Button>
        )}
        <Button type="submit" disabled={pending || (!!doc && !formState.isDirty)}>
          <Save /> {pending ? 'Đang lưu…' : doc ? 'Lưu thay đổi' : 'Lưu nháp'}
        </Button>
      </div>
    </form>
  )
}

function LineError({ msg }: { msg?: string }) {
  return msg ? <p className="text-tone-danger-fg mt-1 text-xs">{msg}</p> : null
}

function WarehouseCell({ control, name }: { control: Control<IDocValues>; name: `items.${number}.${'warehouse_id' | 's_warehouse_id' | 't_warehouse_id'}` }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <LinkSelect
          source={warehouseLink}
          value={field.value || undefined}
          onChange={(id) => field.onChange(id ?? '')}
          clearable={false}
          className="w-full"
        />
      )}
    />
  )
}

/** Tồn hiện có của item tại kho, cảnh báo nếu vượt (backend vẫn chặn khi submit). */
function StockHint({ itemId, warehouseId, qty }: { itemId?: string; warehouseId?: string; qty?: string }) {
  const enabled = !!itemId && !!warehouseId
  const bal = useStockBalance({ item_id: itemId, warehouse_id: warehouseId, page_size: 1 }, enabled)
  if (!enabled || bal.isLoading) return null
  const actual = bal.data?.data[0]?.actual_qty ?? '0'
  const over = dec(qty).gt(dec(actual))
  return (
    <p className={cn('mt-1 text-right text-xs', over ? 'text-tone-danger-fg' : 'text-muted-foreground')}>
      Tồn: <Qty value={actual} />
      {over && ' — không đủ'}
    </p>
  )
}

/** Trang /new: form trống. */
export function DocNew<T extends IDocBase>({ config }: { config: AnyDocConfig<T> }) {
  const Form = config.FormComponent
  return (
    <div className="space-y-(--gap)">
      <PageHeader
        title={`Tạo ${config.singular.toLowerCase()}`}
        description="Lưu nháp trước, kiểm tra rồi mới Submit."
        actions={
          <Button asChild variant="outline">
            <Link to={config.path}>
              <ArrowLeft /> Danh sách
            </Link>
          </Button>
        }
      />
      {Form ? <Form /> : <DocForm config={config} />}
    </div>
  )
}

export type { IDocFormConfig }

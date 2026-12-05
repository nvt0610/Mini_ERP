import { zodResolver } from '@hookform/resolvers/zod'
import { Save } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import type { S } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { Field } from '@/components/erp/doc/DocForm'
import { useDocSave } from '@/components/erp/doc/use-doc-save'
import type { AnyDocConfig, IDocFormProps } from '@/components/erp/doc/types'
import { DateText, Money } from '@/components/erp/format'
import { LinkSelect, type ILinkSource } from '@/components/erp/LinkSelect'
import { ErrorAlert, FieldGrid, Section } from '@/components/erp/states'
import { StatusBadge } from '@/components/erp/badges'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { dec, formatMoney, isMoneyStr } from '@/lib/decimal'
import { purchaseInvoices } from '@/modules/buying/api'
import { modeOfPaymentLink } from '@/modules/master/api'
import { salesInvoices } from '@/modules/selling/api'

type PE = S['PaymentEntryView']
type Doctype = S['InvoiceDoctype']
type Inv = { id: string; name: string; outstanding_amount: string; status?: string | null; due_date?: string | null; grand_total: string }

const schema = z
  .object({
    reference_doctype: z.enum(['Sales Invoice', 'Purchase Invoice']),
    reference_id: z.string().min(1, 'Chọn hoá đơn'),
    mode_of_payment_id: z.string().min(1, 'Chọn phương thức thanh toán'),
    paid_amount: z.string().trim(),
    reference_no: z.string().trim(),
  })
  .refine((v) => !v.paid_amount || (isMoneyStr(v.paid_amount) && dec(v.paid_amount).gt(0)), {
    path: ['paid_amount'],
    message: 'Số tiền phải > 0, tối đa 2 chữ số lẻ',
  })
type Values = z.infer<typeof schema>

const partyOf = (r: unknown) =>
  (r as { customer?: { customer_name: string } }).customer?.customer_name ??
  (r as { supplier?: { supplier_name: string } }).supplier?.supplier_name ??
  ''

/** Chỉ gợi ý hoá đơn còn nợ (đã submit). */
function invoiceSource(doctype: Doctype): ILinkSource<Inv> {
  const r = doctype === 'Sales Invoice' ? salesInvoices : purchaseInvoices
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    listOptions: (q: any) => r.listOptions({ ...q, outstanding: true } as never),
    detailOptions: r.detailOptions,
    getLabel: (x) => `${x.name} · ${partyOf(x)} · còn ${formatMoney(x.outstanding_amount)}`,
  }
}

/** P11 — phiếu thu/chi: chọn hoá đơn, loại phiếu + đối tác suy ra từ hoá đơn (backend tự điền). */
export function PaymentEntryForm({
  config,
  doc,
  onDirtyChange,
}: IDocFormProps<PE> & { config: AnyDocConfig<PE> }) {
  const { can } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const allowed: Doctype[] = [
    ...(can('payment-receive', 'write') ? (['Sales Invoice'] as const) : []),
    ...(can('payment-pay', 'write') ? (['Purchase Invoice'] as const) : []),
  ]
  const fromUrl = params.get('reference_doctype') as Doctype | null

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: doc
      ? {
          reference_doctype: doc.reference_doctype,
          reference_id: doc.reference_id,
          mode_of_payment_id: doc.mode_of_payment_id,
          paid_amount: dec(doc.paid_amount).toString(),
          reference_no: doc.reference_no ?? '',
        }
      : {
          reference_doctype: fromUrl && allowed.includes(fromUrl) ? fromUrl : (allowed[0] ?? 'Sales Invoice'),
          reference_id: params.get('reference_id') ?? '',
          mode_of_payment_id: '',
          paid_amount: '',
          reference_no: '',
        },
  })
  const { control, formState, handleSubmit, reset, setValue } = form
  const doctype = useWatch({ control, name: 'reference_doctype' })
  const refId = useWatch({ control, name: 'reference_id' })
  const source = useMemo(() => invoiceSource(doctype), [doctype])
  const inv = (doctype === 'Sales Invoice' ? salesInvoices : purchaseInvoices).useOne(refId || undefined)
  const { save, pending, error } = useDocSave(config, doc)

  useEffect(() => onDirtyChange?.(formState.isDirty), [formState.isDirty, onDirtyChange])

  const onSubmit = handleSubmit(async (v) => {
    const body = {
      reference_doctype: v.reference_doctype,
      reference_id: v.reference_id,
      mode_of_payment_id: v.mode_of_payment_id,
      ...(v.paid_amount ? { paid_amount: v.paid_amount } : {}),
      ...(v.reference_no ? { reference_no: v.reference_no } : {}),
    }
    const r = await save(body).catch(() => null)
    if (r && doc) reset({ ...v, paid_amount: dec(r.paid_amount).toString() })
  })

  const errs = formState.errors
  const i = inv.data as Inv | undefined
  const over = i && form.watch('paid_amount') && dec(form.watch('paid_amount')).gt(dec(i.outstanding_amount))

  return (
    <form onSubmit={onSubmit} className="space-y-(--gap)" noValidate>
      <Section>
        <div className="grid gap-(--gap) sm:grid-cols-2">
          <Field label="Loại phiếu">
            <Controller
              control={control}
              name="reference_doctype"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => {
                    field.onChange(v)
                    setValue('reference_id', '', { shouldDirty: true })
                  }}
                  disabled={allowed.length < 2}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {allowed.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d === 'Sales Invoice' ? 'Phiếu thu (từ hoá đơn bán)' : 'Phiếu chi (cho hoá đơn mua)'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Hoá đơn" error={errs.reference_id?.message} hint="Chỉ hiện hoá đơn còn nợ">
            <Controller
              control={control}
              name="reference_id"
              render={({ field }) => (
                <LinkSelect
                  key={doctype}
                  source={source}
                  value={field.value || undefined}
                  onChange={(id) => field.onChange(id ?? '')}
                  clearable={false}
                  className="w-full"
                />
              )}
            />
          </Field>
          <Field label="Phương thức" error={errs.mode_of_payment_id?.message}>
            <Controller
              control={control}
              name="mode_of_payment_id"
              render={({ field }) => (
                <LinkSelect
                  source={modeOfPaymentLink}
                  value={field.value || undefined}
                  onChange={(id) => field.onChange(id ?? '')}
                  clearable={false}
                  className="w-full"
                />
              )}
            />
          </Field>
          <Field
            label="Số tiền"
            error={errs.paid_amount?.message ?? (over ? 'Vượt số còn nợ — backend sẽ từ chối' : undefined)}
            hint={i ? `Để trống = trả hết ${formatMoney(i.outstanding_amount)}` : 'Để trống = trả hết số còn nợ'}
          >
            <Input className="num text-right" inputMode="decimal" {...form.register('paid_amount')} />
          </Field>
          <Field label="Số tham chiếu" hint="Mã giao dịch ngân hàng… (tuỳ chọn)">
            <Input {...form.register('reference_no')} />
          </Field>
        </div>
      </Section>

      {i && (
        <Section title="Hoá đơn được thanh toán">
          <FieldGrid
            fields={[
              { label: 'Số', value: i.name },
              { label: 'Đối tác', value: partyOf(i) },
              { label: 'Tình trạng', value: <StatusBadge status={i.status} /> },
              { label: 'Hạn thanh toán', value: <DateText value={i.due_date} /> },
              { label: 'Tổng tiền', value: <Money value={i.grand_total} /> },
              { label: 'Còn nợ', value: <Money value={i.outstanding_amount} className="text-base font-semibold" /> },
            ]}
          />
        </Section>
      )}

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
        <Button type="submit" disabled={pending || allowed.length === 0 || (!!doc && !formState.isDirty)}>
          <Save /> {pending ? 'Đang lưu…' : doc ? 'Lưu thay đổi' : 'Lưu nháp'}
        </Button>
      </div>
    </form>
  )
}

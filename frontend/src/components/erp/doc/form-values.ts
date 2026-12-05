// Giá trị form chứng từ ↔ DTO backend. Hàm thuần để test không cần render.
import { z } from 'zod'
import { dec, isMoneyStr, isQtyStr } from '@/lib/decimal'
import type { IDocFormConfig } from './types'

export interface ILineValues {
  item_id: string
  warehouse_id: string
  s_warehouse_id: string
  t_warehouse_id: string
  qty: string
  rate: string
  /** id dòng chứng từ nguồn (purchase_order_item_id…) — giữ nguyên khi lưu. */
  src_id: string
  src_name: string
}

export interface IDocValues {
  party_id: string
  date: string
  stock_entry_type: string
  items: ILineValues[]
}

export const emptyLine = (prev?: ILineValues): ILineValues => ({
  item_id: '',
  warehouse_id: prev?.warehouse_id ?? '',
  s_warehouse_id: prev?.s_warehouse_id ?? '',
  t_warehouse_id: prev?.t_warehouse_id ?? '',
  qty: '1',
  rate: '',
  src_id: '',
  src_name: '',
})

export const emptyDoc = (cfg: IDocFormConfig): IDocValues => ({
  party_id: '',
  date: '',
  stock_entry_type: cfg.stockEntry ? 'Material Receipt' : '',
  items: [emptyLine()],
})

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))

/** Chứng từ (View) → giá trị form khi sửa Draft. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fromDoc(cfg: IDocFormConfig, doc: any): IDocValues {
  const src = cfg.line.source
  return {
    party_id: cfg.party ? s(doc[cfg.party.field]) : '',
    date: cfg.date ? s(doc[cfg.date.field]).slice(0, 10) : '',
    stock_entry_type: s(doc.stock_entry_type),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (doc.items ?? []).map((l: any) => ({
      item_id: s(l.item_id),
      warehouse_id: s(l.warehouse_id),
      s_warehouse_id: s(l.s_warehouse_id),
      t_warehouse_id: s(l.t_warehouse_id),
      qty: dec(l.qty).abs().toString(),
      rate: cfg.stockEntry ? s(l.basic_rate) && dec(l.basic_rate).toString() : s(l.rate) && dec(l.rate).toString(),
      src_id: src ? s(l[src.field]) : '',
      src_name: src ? s(l[src.view]?.parent?.name) : '',
    })),
  }
}

/** Giá trị form → body DTO (bỏ chuỗi rỗng). */
export function toDto(cfg: IDocFormConfig, v: IDocValues): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (cfg.party) out[cfg.party.field] = v.party_id
  if (cfg.date && v.date) out[cfg.date.field] = v.date
  if (cfg.stockEntry) out.stock_entry_type = v.stock_entry_type
  const type = v.stock_entry_type
  out.items = v.items.map((l) => {
    const line: Record<string, string> = { item_id: l.item_id, qty: l.qty.trim() }
    if (cfg.stockEntry) {
      if (type !== 'Material Receipt' && l.s_warehouse_id) line.s_warehouse_id = l.s_warehouse_id
      if (type !== 'Material Issue' && l.t_warehouse_id) line.t_warehouse_id = l.t_warehouse_id
      if (type === 'Material Receipt' && l.rate.trim()) line.basic_rate = l.rate.trim()
    } else {
      if (cfg.line.warehouse) line.warehouse_id = l.warehouse_id
      if (l.rate.trim()) line.rate = l.rate.trim()
    }
    if (cfg.line.source && l.src_id) line[cfg.line.source.field] = l.src_id
    return line
  })
  return out
}

/** Zod schema theo cấu hình — lỗi gắn vào đúng ô (items.0.qty…). */
export function buildDocSchema(cfg: IDocFormConfig) {
  return z
    .object({
      party_id: z.string(),
      date: z.string(),
      stock_entry_type: z.string(),
      items: z
        .array(
          z.object({
            item_id: z.string(),
            warehouse_id: z.string(),
            s_warehouse_id: z.string(),
            t_warehouse_id: z.string(),
            qty: z.string(),
            rate: z.string(),
            src_id: z.string(),
            src_name: z.string(),
          }),
        )
        .min(1, 'Cần ít nhất một dòng hàng'),
    })
    .superRefine((v, ctx) => {
      const err = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })
      if (cfg.party && !v.party_id) err(['party_id'], `Chọn ${cfg.party.label.toLowerCase()}`)
      const type = v.stock_entry_type
      v.items.forEach((l, i) => {
        if (!l.item_id) err(['items', i, 'item_id'], 'Chọn mặt hàng')
        const q = l.qty.trim()
        if (!isQtyStr(q) || !dec(q).gt(0)) err(['items', i, 'qty'], 'Số lượng phải > 0, tối đa 3 chữ số lẻ')
        if (l.rate.trim() && !isMoneyStr(l.rate)) err(['items', i, 'rate'], 'Đơn giá phải là số ≥ 0, tối đa 2 chữ số lẻ')
        if (cfg.line.warehouse && !l.warehouse_id) err(['items', i, 'warehouse_id'], 'Chọn kho')
        if (cfg.stockEntry) {
          if (type !== 'Material Receipt' && !l.s_warehouse_id) err(['items', i, 's_warehouse_id'], 'Chọn kho xuất')
          if (type !== 'Material Issue' && !l.t_warehouse_id) err(['items', i, 't_warehouse_id'], 'Chọn kho nhập')
          if (type === 'Material Transfer' && l.s_warehouse_id && l.s_warehouse_id === l.t_warehouse_id)
            err(['items', i, 't_warehouse_id'], 'Kho nhập phải khác kho xuất')
        }
      })
    })
}

/** Tổng ước tính (backend tính lại khi lưu). */
export function estimateTotal(items: Pick<ILineValues, 'qty' | 'rate'>[]): string {
  return items.reduce((acc, l) => acc.plus(dec(l.qty).times(dec(l.rate))), dec(0)).toString()
}

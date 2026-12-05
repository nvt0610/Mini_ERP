import { describe, expect, it } from 'vitest'
import { buildDocSchema, emptyDoc, estimateTotal, fromDoc, toDto, type IDocValues } from './form-values'
import type { IDocFormConfig } from './types'

const po: IDocFormConfig = {
  party: { field: 'supplier_id', label: 'Nhà cung cấp', source: {} as never },
  date: { field: 'schedule_date', label: 'Dự kiến' },
  line: { warehouse: true, rate: 'buying' },
}
const pr: IDocFormConfig = {
  party: po.party,
  line: { warehouse: true, source: { field: 'purchase_order_item_id', view: 'purchase_order_item', label: 'từ' } },
}
const ste: IDocFormConfig = { stockEntry: true, line: {} }

const line = (over: Partial<IDocValues['items'][number]> = {}) => ({
  item_id: 'i1',
  warehouse_id: 'w1',
  s_warehouse_id: '',
  t_warehouse_id: '',
  qty: '2',
  rate: '',
  src_id: '',
  src_name: '',
  ...over,
})

describe('toDto', () => {
  it('bỏ trường rỗng, giữ chuỗi số', () => {
    const v: IDocValues = { party_id: 's1', date: '', stock_entry_type: '', items: [line({ rate: '1500.5' })] }
    expect(toDto(po, v)).toEqual({
      supplier_id: 's1',
      items: [{ item_id: 'i1', qty: '2', warehouse_id: 'w1', rate: '1500.5' }],
    })
  })

  it('giữ id dòng nguồn', () => {
    const v: IDocValues = { party_id: 's1', date: '', stock_entry_type: '', items: [line({ src_id: 'poi1' })] }
    expect(toDto(pr, v).items).toEqual([{ item_id: 'i1', qty: '2', warehouse_id: 'w1', purchase_order_item_id: 'poi1' }])
  })

  it('stock entry: chỉ gửi kho theo loại phiếu, basic_rate chỉ cho Receipt', () => {
    const items = [line({ s_warehouse_id: 'a', t_warehouse_id: 'b', rate: '10' })]
    expect(toDto(ste, { party_id: '', date: '', stock_entry_type: 'Material Issue', items }).items).toEqual([
      { item_id: 'i1', qty: '2', s_warehouse_id: 'a' },
    ])
    expect(toDto(ste, { party_id: '', date: '', stock_entry_type: 'Material Receipt', items }).items).toEqual([
      { item_id: 'i1', qty: '2', t_warehouse_id: 'b', basic_rate: '10' },
    ])
  })
})

describe('fromDoc', () => {
  it('đọc View → form, ngày cắt YYYY-MM-DD, tên chứng từ nguồn', () => {
    const v = fromDoc(pr, {
      supplier_id: 's1',
      items: [
        {
          item_id: 'i1',
          warehouse_id: 'w1',
          qty: '3.000',
          rate: '100.000000',
          purchase_order_item_id: 'poi1',
          purchase_order_item: { parent: { id: 'p', name: 'PO-0001' } },
        },
      ],
    })
    expect(v.items[0]).toMatchObject({ qty: '3', rate: '100', src_id: 'poi1', src_name: 'PO-0001' })
    expect(fromDoc(po, { schedule_date: '2026-12-15T00:00:00.000Z', items: [] }).date).toBe('2026-12-15')
  })
})

describe('buildDocSchema', () => {
  it('báo lỗi đúng ô', () => {
    const r = buildDocSchema(po).safeParse({
      party_id: '',
      date: '',
      stock_entry_type: '',
      items: [line({ item_id: '', qty: '0', warehouse_id: '', rate: 'abc' })],
    })
    expect(r.success).toBe(false)
    const paths = r.error!.issues.map((i) => i.path.join('.'))
    expect(paths).toEqual(
      expect.arrayContaining(['party_id', 'items.0.item_id', 'items.0.qty', 'items.0.warehouse_id', 'items.0.rate']),
    )
  })

  it('transfer: kho nhập phải khác kho xuất', () => {
    const r = buildDocSchema(ste).safeParse({
      ...emptyDoc(ste),
      stock_entry_type: 'Material Transfer',
      items: [line({ s_warehouse_id: 'a', t_warehouse_id: 'a' })],
    })
    expect(r.error?.issues.map((i) => i.path.join('.'))).toEqual(['items.0.t_warehouse_id'])
  })
})

it('estimateTotal dùng Decimal', () => {
  expect(estimateTotal([{ qty: '0.1', rate: '3' }, { qty: '0.2', rate: '3' }])).toBe('0.9')
})

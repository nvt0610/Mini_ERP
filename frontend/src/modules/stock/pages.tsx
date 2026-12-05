import { useNavigate } from 'react-router'
import type { S } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { DataTable } from '@/components/erp/DataTable'
import { dateCol, moneyCol, qtyCol, textCol } from '@/components/erp/doc/columns'
import { ClearFilters, DateRangeFilter, FilterBar, SearchFilter, SelectFilter } from '@/components/erp/filters'
import { Money, Qty } from '@/components/erp/format'
import { LinkSelect } from '@/components/erp/LinkSelect'
import { PageHeader } from '@/components/erp/PageHeader'
import { ToneBadge } from '@/components/erp/Tone'
import { TableCell, TableRow } from '@/components/ui/table'
import { str, useUrlQuery } from '@/hooks/use-url-query'
import { sum } from '@/lib/decimal'
import { DOCTYPE_ROUTE, VOUCHER_TYPE } from '@/lib/labels'
import { itemLink, warehouseLink } from '@/modules/master/api'
import { useStockBalance, useStockLedger } from './api'
import { Link } from 'react-router'

type Bin = S['BinView']
type Sle = S['StockLedgerView']

const itemCell = (i: { item_code: string; item_name: string }) => (
  <div>
    <div className="font-medium">{i.item_code}</div>
    <div className="text-muted-foreground text-xs">{i.item_name}</div>
  </div>
)

// P14 — Tồn kho
export function StockBalancePage() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const { query, page, pageSize, set } = useUrlQuery()
  const q = {
    page,
    page_size: pageSize,
    q: str(query.q),
    item_id: str(query.item_id),
    warehouse_id: str(query.warehouse_id),
    in_stock: str(query.in_stock) === 'true' ? true : undefined,
    below_min: str(query.below_min) === 'true' ? true : undefined,
    bin_id: str(query.bin_id),
  }
  const data = useStockBalance(q)
  const rows = data.data?.data
  const canLedger = can('stock-ledger')

  return (
    <>
      <PageHeader title="Tồn kho" description="Số lượng và giá trị tồn theo mặt hàng × kho (giá vốn bình quân)." />
      <FilterBar>
        <SearchFilter value={q.q} onChange={(v) => set({ q: v })} placeholder="Tìm mã / tên hàng…" />
        <LinkSelect source={itemLink} value={q.item_id} onChange={(item_id) => set({ item_id })} placeholder="Mặt hàng" />
        <LinkSelect source={warehouseLink} value={q.warehouse_id} onChange={(warehouse_id) => set({ warehouse_id })} placeholder="Kho" />
        <SelectFilter
          placeholder="Lọc"
          value={q.below_min ? 'below_min' : q.in_stock ? 'in_stock' : undefined}
          onChange={(v) => set({ below_min: v === 'below_min' ? 'true' : undefined, in_stock: v === 'in_stock' ? 'true' : undefined })}
          options={[
            { value: 'in_stock', label: 'Còn hàng' },
            { value: 'below_min', label: 'Dưới mức tối thiểu' },
          ]}
        />
        <ClearFilters show={Object.keys(query).some((k) => !['page', 'page_size'].includes(k))} onClick={() => set(Object.fromEntries(Object.keys(query).map((k) => [k, undefined])))} />
      </FilterBar>
      <DataTable<Bin>
        columns={[
          textCol('item', 'Mặt hàng', (r) => itemCell(r.item)),
          textCol('wh', 'Kho', (r) => r.warehouse.name),
          qtyCol('Tồn', (r) => r.actual_qty),
          textCol('min', 'Tối thiểu', (r) =>
            r.below_min_qty ? (
              <ToneBadge tone="danger">
                <Qty value={r.min_qty} /> · thấp
              </ToneBadge>
            ) : (
              <Qty value={r.min_qty} className="text-muted-foreground" />
            ),
          ),
          moneyCol('Giá vốn BQ', (r) => r.valuation_rate),
          moneyCol('Giá trị tồn', (r) => r.stock_value),
          dateCol('Cập nhật', (r) => r.updated_at, true),
        ]}
        data={rows}
        isLoading={data.isLoading}
        isFetching={data.isFetching}
        error={data.error}
        onRetry={() => data.refetch()}
        getRowClassName={(r) => (r.below_min_qty ? 'bg-tone-danger-bg/40' : undefined)}
        onRowClick={canLedger ? (r) => navigate(`/stock/ledger?item_id=${r.item_id}&warehouse_id=${r.warehouse_id}`) : undefined}
        footer={
          rows && rows.length > 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-right font-medium">
                Tổng giá trị (trang này)
              </TableCell>
              <TableCell className="text-right font-semibold">
                <Money value={sum(rows.map((r) => r.stock_value)).toFixed(2)} />
              </TableCell>
              <TableCell />
            </TableRow>
          ) : undefined
        }
        pagination={{ page, pageSize, total: data.data?.total ?? 0, onChange: set }}
      />
    </>
  )
}

// P15 — Sổ kho
export function StockLedgerPage() {
  const { query, page, pageSize, set } = useUrlQuery()
  const q = {
    page,
    page_size: pageSize,
    item_id: str(query.item_id),
    warehouse_id: str(query.warehouse_id),
    voucher_type: str(query.voucher_type) as Sle['voucher_type'] | undefined,
    voucher_id: str(query.voucher_id),
    from_date: str(query.from_date),
    to_date: str(query.to_date),
  }
  const data = useStockLedger(q)
  return (
    <>
      <PageHeader title="Sổ kho" description="Mọi biến động nhập/xuất. Bút toán đã huỷ không hiện." />
      <FilterBar>
        <LinkSelect source={itemLink} value={q.item_id} onChange={(item_id) => set({ item_id })} placeholder="Mặt hàng" />
        <LinkSelect source={warehouseLink} value={q.warehouse_id} onChange={(warehouse_id) => set({ warehouse_id })} placeholder="Kho" />
        <SelectFilter
          placeholder="Loại chứng từ"
          value={q.voucher_type}
          onChange={(voucher_type) => set({ voucher_type })}
          options={Object.entries(VOUCHER_TYPE).map(([value, label]) => ({ value, label }))}
        />
        <DateRangeFilter from={q.from_date} to={q.to_date} onChange={set} />
        <ClearFilters show={Object.keys(query).some((k) => !['page', 'page_size'].includes(k))} onClick={() => set(Object.fromEntries(Object.keys(query).map((k) => [k, undefined])))} />
      </FilterBar>
      <DataTable<Sle>
        columns={[
          dateCol('Thời điểm', (r) => r.posting_datetime, true),
          textCol('item', 'Mặt hàng', (r) => itemCell(r.item)),
          textCol('wh', 'Kho', (r) => r.warehouse.name),
          textCol('voucher', 'Chứng từ', (r) => (
            <Link to={`${DOCTYPE_ROUTE[r.voucher_type]}/${r.voucher_id}`} className="text-primary hover:underline">
              {VOUCHER_TYPE[r.voucher_type]}
            </Link>
          )),
          qtyCol('SL +/−', (r) => r.actual_qty),
          qtyCol('Tồn sau', (r) => r.qty_after_transaction),
          moneyCol('Giá nhập', (r) => r.incoming_rate),
          moneyCol('Giá vốn', (r) => r.valuation_rate),
          moneyCol('Chênh lệch GT', (r) => r.stock_value_difference),
        ]}
        data={data.data?.data}
        isLoading={data.isLoading}
        isFetching={data.isFetching}
        error={data.error}
        onRetry={() => data.refetch()}
        pagination={{ page, pageSize, total: data.data?.total ?? 0, onChange: set }}
      />
    </>
  )
}

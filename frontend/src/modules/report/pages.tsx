import { Download } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import type { S } from '@/api/types'
import { StatusBadge } from '@/components/erp/badges'
import { DataTable } from '@/components/erp/DataTable'
import { dateCol, moneyCol, nameCol, textCol } from '@/components/erp/doc/columns'
import { DateRangeFilter, FilterBar, SearchFilter, SelectFilter } from '@/components/erp/filters'
import { Money } from '@/components/erp/format'
import { LinkSelect } from '@/components/erp/LinkSelect'
import { PageHeader } from '@/components/erp/PageHeader'
import { ErrorAlert, FieldGrid, Section } from '@/components/erp/states'
import { ToneBadge } from '@/components/erp/Tone'
import { Button } from '@/components/ui/button'
import { TableCell, TableRow } from '@/components/ui/table'
import { str, useUrlQuery } from '@/hooks/use-url-query'
import { downloadCsv, fetchAllPages, toCsv } from '@/lib/csv'
import { firstDayOfMonthIso, formatDate, formatDateTime, todayIso } from '@/lib/date'
import { statusLabel } from '@/lib/labels'
import { customerLink, supplierLink } from '@/modules/master/api'
import { fetchRegister, useIntegrityCheck, useRegister, type RegisterQuery } from './api'

type Row = S['RegisterRowView']
const INVOICE_STATUSES = ['Unpaid', 'Partly Paid', 'Overdue', 'Paid']

// P17 / P18 — Sổ bán hàng / Sổ mua hàng
export function RegisterPage({ kind }: { kind: 'sales' | 'purchase' }) {
  const navigate = useNavigate()
  const { query, page, pageSize, set } = useUrlQuery()
  const q: RegisterQuery = {
    page,
    page_size: pageSize,
    // Mặc định tháng này
    from_date: str(query.from_date) ?? firstDayOfMonthIso(),
    to_date: str(query.to_date) ?? todayIso(),
    party_id: str(query.party_id),
    status: str(query.status) as RegisterQuery['status'],
    q: str(query.q),
  }
  const data = useRegister(kind, q)
  const t = data.data?.totals
  const sales = kind === 'sales'
  const base = sales ? '/sales-invoices' : '/purchase-invoices'
  const [exporting, setExporting] = useState(false)

  // Xuất toàn bộ kết quả lọc (không chỉ trang đang xem).
  const exportCsv = async () => {
    setExporting(true)
    try {
      const rows = await fetchAllPages((p) => fetchRegister(kind, { ...q, page: p, page_size: 100 }))
      const csv = toCsv<Row>(
        [
          { header: 'Số hoá đơn', value: (r) => r.name },
          { header: 'Ngày', value: (r) => formatDate(r.posting_date) },
          { header: 'Hạn thanh toán', value: (r) => formatDate(r.due_date) },
          { header: sales ? 'Khách hàng' : 'Nhà cung cấp', value: (r) => r.party_name },
          { header: 'Số dòng', value: (r) => r.item_count },
          { header: 'Tổng tiền', value: (r) => r.grand_total },
          { header: 'Đã trả', value: (r) => r.paid_amount },
          { header: 'Còn nợ', value: (r) => r.outstanding_amount },
          { header: 'Tình trạng', value: (r) => statusLabel(r.status).label },
        ],
        rows,
      )
      downloadCsv(`${sales ? 'so-ban-hang' : 'so-mua-hang'}_${q.from_date}_${q.to_date}.csv`, csv)
      toast.success(`Đã xuất ${rows.length} hoá đơn`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <PageHeader
        title={sales ? 'Sổ bán hàng' : 'Sổ mua hàng'}
        description="Hoá đơn đã duyệt theo kỳ; dòng tổng tính trên toàn bộ kết quả lọc."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={exporting || !data.data?.total}>
            <Download /> {exporting ? 'Đang xuất…' : 'Xuất CSV'}
          </Button>
        }
      />
      <FilterBar>
        <DateRangeFilter from={q.from_date} to={q.to_date} onChange={set} />
        <LinkSelect
          source={(sales ? customerLink : supplierLink) as typeof customerLink}
          value={q.party_id}
          onChange={(party_id) => set({ party_id })}
          placeholder={sales ? 'Khách hàng' : 'Nhà cung cấp'}
        />
        <SelectFilter
          placeholder="Tình trạng"
          value={str(query.status)}
          onChange={(status) => set({ status })}
          options={INVOICE_STATUSES.map((s) => ({ value: s, label: statusLabel(s).label }))}
        />
        <SearchFilter value={q.q} onChange={(v) => set({ q: v })} placeholder="Tìm số hoá đơn…" />
      </FilterBar>
      <DataTable<Row>
        columns={[
          nameCol(),
          dateCol('Ngày', (r) => r.posting_date),
          dateCol('Hạn', (r) => r.due_date),
          textCol('party', sales ? 'Khách hàng' : 'Nhà cung cấp', (r) => r.party_name),
          textCol('n', 'Số dòng', (r) => <span className="num">{r.item_count}</span>),
          moneyCol('Tổng tiền', (r) => r.grand_total),
          moneyCol('Đã trả', (r) => r.paid_amount),
          moneyCol('Còn nợ', (r) => r.outstanding_amount),
          textCol('status', 'Tình trạng', (r) => <StatusBadge status={r.status} />),
        ]}
        data={data.data?.data}
        isLoading={data.isLoading}
        isFetching={data.isFetching}
        error={data.error}
        onRetry={() => data.refetch()}
        onRowClick={(r) => navigate(`${base}/${r.id}`)}
        footer={
          t ? (
            <TableRow>
              <TableCell colSpan={5} className="font-medium">
                Tổng {t.invoice_count} hoá đơn
              </TableCell>
              <TableCell className="text-right font-semibold"><Money value={t.grand_total} /></TableCell>
              <TableCell className="text-right font-semibold"><Money value={t.paid_amount} /></TableCell>
              <TableCell className="text-right font-semibold"><Money value={t.outstanding_amount} /></TableCell>
              <TableCell />
            </TableRow>
          ) : undefined
        }
        pagination={{ page, pageSize, total: data.data?.total ?? 0, onChange: set }}
      />
    </>
  )
}

// P27 — Kiểm tra toàn vẹn
export function IntegrityPage() {
  const run = useIntegrityCheck()
  const r = run.data
  return (
    <div className="space-y-(--gap)">
      <PageHeader
        title="Kiểm tra toàn vẹn dữ liệu"
        description="Đối chiếu tồn kho, sổ kho, công nợ, tiến độ chứng từ. Chỉ đọc — không tự sửa. Job chạy 01:00 hằng ngày và báo khi lệch."
        actions={
          <Button onClick={() => run.mutate(undefined, { onError: (e) => toast.error(e.message) })} disabled={run.isPending}>
            {run.isPending ? 'Đang kiểm tra…' : 'Chạy kiểm tra'}
          </Button>
        }
      />
      <ErrorAlert error={run.error} />
      {r && (
        <>
          <Section>
            <FieldGrid
              fields={[
                { label: 'Kết quả', value: r.ok ? <ToneBadge tone="success">Khớp</ToneBadge> : <ToneBadge tone="danger">Có {r.issues.length} lệch</ToneBadge> },
                { label: 'Thời điểm', value: formatDateTime(r.checked_at) },
                { label: 'Nhóm đã kiểm', value: r.checks.join(', ') },
              ]}
            />
          </Section>
          {!r.ok && (
            <DataTable<S['IntegrityIssueView']>
              columns={[
                textCol('check', 'Nhóm', (x) => x.check),
                textCol('ref', 'Tham chiếu', (x) => <code className="text-xs">{x.ref}</code>),
                textCol('exp', 'Mong đợi', (x) => <span className="num">{x.expected}</span>),
                textCol('act', 'Thực tế', (x) => <span className="num text-tone-danger-fg">{x.actual}</span>),
              ]}
              data={r.issues}
            />
          )}
        </>
      )}
    </div>
  )
}


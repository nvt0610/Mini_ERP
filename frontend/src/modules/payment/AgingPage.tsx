import { useMutation, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { client, unwrap } from '@/api/client'
import type { S } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { DataTable } from '@/components/erp/DataTable'
import { moneyCol, textCol } from '@/components/erp/doc/columns'
import { FilterBar } from '@/components/erp/filters'
import { Money } from '@/components/erp/format'
import { LinkSelect } from '@/components/erp/LinkSelect'
import { PageHeader } from '@/components/erp/PageHeader'
import { Button } from '@/components/ui/button'
import { TableCell, TableRow } from '@/components/ui/table'
import { str, useUrlQuery } from '@/hooks/use-url-query'
import { formatDate } from '@/lib/date'
import { customerLink, supplierLink } from '@/modules/master/api'
import { usePayable, useReceivable } from './api'

type Row = S['AgingRowView']

// P12 / P13 — Công nợ phải thu / phải trả theo tuổi nợ
export function AgingPage({ kind }: { kind: 'receivable' | 'payable' }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { query, set } = useUrlQuery()
  const party_id = str(query.party_id)
  const recv = kind === 'receivable'
  const r = useReceivable(party_id, recv)
  const p = usePayable(party_id, !recv)
  const data = recv ? r : p
  const refresh = useMutation({
    mutationFn: () => unwrap(client.POST('/api/accounts/refresh-overdue')),
    onSuccess: (x) => {
      toast.success(`Đã chuyển Quá hạn: ${x.sales_invoices} HĐ bán, ${x.purchase_invoices} HĐ mua`)
      qc.invalidateQueries({ queryKey: [kind] })
    },
    onError: (e) => toast.error(e.message),
  })
  const t = data.data?.total
  const invoicePath = recv ? '/sales-invoices' : '/purchase-invoices'
  const partyKey = recv ? 'customer_id' : 'supplier_id'

  return (
    <>
      <PageHeader
        title={recv ? 'Công nợ phải thu' : 'Công nợ phải trả'}
        description={data.data ? `Tính đến ${formatDate(data.data.as_of)} · tuổi nợ theo ngày hoá đơn` : undefined}
        actions={
          user?.roles.includes('ADMIN') && (
            <Button variant="outline" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
              <RefreshCw /> Cập nhật quá hạn ngay
            </Button>
          )
        }
      />
      <FilterBar>
        <LinkSelect
          source={(recv ? customerLink : supplierLink) as typeof customerLink}
          value={party_id}
          onChange={(id) => set({ party_id: id })}
          placeholder={recv ? 'Khách hàng' : 'Nhà cung cấp'}
        />
      </FilterBar>
      <DataTable<Row>
        columns={[
          textCol('party', recv ? 'Khách hàng' : 'Nhà cung cấp', (x) => <span className="font-medium">{x.party_name}</span>),
          textCol('n', 'Số HĐ', (x) => <span className="num">{x.invoice_count}</span>),
          moneyCol('Còn nợ', (x) => x.outstanding),
          moneyCol('0–30 ngày', (x) => x.range_0_30),
          moneyCol('31–60 ngày', (x) => x.range_31_60),
          moneyCol('> 60 ngày', (x) => x.range_61_plus),
          textCol('age', 'Lâu nhất', (x) => <span className="num">{x.oldest_age_days} ngày</span>),
        ]}
        data={data.data?.rows}
        isLoading={data.isLoading}
        error={data.error}
        onRetry={() => data.refetch()}
        // Drill-down: hoá đơn còn nợ của đối tác
        onRowClick={(x) => navigate(`${invoicePath}?${partyKey}=${x.party_id}&status=Unpaid&status=Partly%20Paid&status=Overdue`)}
        footer={
          t ? (
            <TableRow>
              <TableCell className="font-medium">Tổng</TableCell>
              <TableCell className="num">{t.invoice_count}</TableCell>
              <TableCell className="text-right font-semibold"><Money value={t.outstanding} /></TableCell>
              <TableCell className="text-right font-semibold"><Money value={t.range_0_30} /></TableCell>
              <TableCell className="text-right font-semibold"><Money value={t.range_31_60} /></TableCell>
              <TableCell className="text-right font-semibold"><Money value={t.range_61_plus} /></TableCell>
              <TableCell />
            </TableRow>
          ) : undefined
        }
      />
    </>
  )
}

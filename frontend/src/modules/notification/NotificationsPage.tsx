import { CheckCheck } from 'lucide-react'
import { useNavigate } from 'react-router'
import type { S } from '@/api/types'
import { LabelBadge } from '@/components/erp/badges'
import { DataTable } from '@/components/erp/DataTable'
import { dateCol, textCol } from '@/components/erp/doc/columns'
import { FilterBar, SelectFilter } from '@/components/erp/filters'
import { PageHeader } from '@/components/erp/PageHeader'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { str, useUrlQuery } from '@/hooks/use-url-query'
import { NOTIFICATION_KIND } from '@/lib/labels'
import { cn } from '@/lib/utils'
import { useMarkAllRead, useMarkRead, useNotifications } from './api'
import { notificationTarget } from './target'

type N = S['NotificationView']

export function NotificationsPage() {
  const navigate = useNavigate()
  const { query, page, pageSize, set } = useUrlQuery()
  const tab = str(query.tab) ?? 'unread'
  const kind = str(query.kind) as N['kind'] | undefined
  const data = useNotifications({ page, page_size: pageSize, is_read: tab === 'unread' ? false : undefined, kind })
  const read = useMarkRead()
  const readAll = useMarkAllRead()

  return (
    <>
      <PageHeader
        title="Thông báo"
        description={data.data ? `${data.data.unread_count} chưa đọc` : undefined}
        actions={
          <Button variant="outline" onClick={() => readAll.mutate()} disabled={readAll.isPending || !data.data?.unread_count}>
            <CheckCheck /> Đánh dấu đã đọc hết
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={(v) => set({ tab: v === 'unread' ? undefined : v })} className="mb-3">
        <TabsList>
          <TabsTrigger value="unread">Chưa đọc</TabsTrigger>
          <TabsTrigger value="all">Tất cả</TabsTrigger>
        </TabsList>
      </Tabs>
      <FilterBar>
        <SelectFilter
          placeholder="Loại"
          value={kind}
          onChange={(k) => set({ kind: k })}
          options={Object.entries(NOTIFICATION_KIND).map(([value, l]) => ({ value, label: l.label }))}
        />
      </FilterBar>
      <DataTable<N>
        columns={[
          textCol('kind', 'Loại', (n) => <LabelBadge value={NOTIFICATION_KIND[n.kind]} />, 'w-40'),
          textCol('title', 'Nội dung', (n) => <span className={cn(!n.is_read && 'font-semibold')}>{n.title}</span>, 'whitespace-normal'),
          dateCol('Lúc', (n) => n.created_at, true),
        ]}
        data={data.data?.data}
        isLoading={data.isLoading}
        isFetching={data.isFetching}
        error={data.error}
        onRetry={() => data.refetch()}
        getRowClassName={(n) => (!n.is_read ? 'bg-accent/40' : undefined)}
        onRowClick={(n) => {
          if (!n.is_read) read.mutate(n.id)
          const to = notificationTarget(n)
          if (to) navigate(to)
        }}
        pagination={{ page, pageSize, total: data.data?.total ?? 0, onChange: set }}
      />
    </>
  )
}

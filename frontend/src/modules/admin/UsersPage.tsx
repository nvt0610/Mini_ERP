import { Plus } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { isApiError } from '@/api/errors'
import type { S } from '@/api/types'
import { NotFound } from '@/app/layout/ErrorPages'
import { BoolBadge } from '@/components/erp/badges'
import { DataTable } from '@/components/erp/DataTable'
import { dateCol, textCol } from '@/components/erp/doc/columns'
import { PageHeader } from '@/components/erp/PageHeader'
import { ErrorAlert, FieldGrid, PageSkeleton, Section } from '@/components/erp/states'
import { ToneBadge } from '@/components/erp/Tone'
import { Button } from '@/components/ui/button'
import { useUrlQuery } from '@/hooks/use-url-query'
import { formatDateTime } from '@/lib/date'
import { ROLE } from '@/lib/labels'
import { users } from './api'

type U = S['UserView']
const roles = (u: U) => (
  <span className="flex flex-wrap gap-1">
    {u.roles.map((r) => (
      <ToneBadge key={r} tone={r === 'ADMIN' ? 'purple' : 'info'}>
        {ROLE[r]}
      </ToneBadge>
    ))}
  </span>
)

// P26 — Người dùng (Phase 1: danh sách + chi tiết; tạo/sửa ở Phase 2)
export function UsersPage() {
  const navigate = useNavigate()
  const { page, pageSize, set } = useUrlQuery()
  const list = users.useList({ page, page_size: pageSize })
  return (
    <>
      <PageHeader
        title="Người dùng"
        actions={
          <Button asChild>
            <Link to="/admin/users/new">
              <Plus /> Thêm người dùng
            </Link>
          </Button>
        }
      />
      <DataTable<U>
        columns={[
          textCol('email', 'Email', (u) => <span className="font-medium">{u.email}</span>),
          textCol('name', 'Họ tên', (u) => u.full_name),
          textCol('roles', 'Vai trò', roles),
          textCol('enabled', 'Trạng thái', (u) => <BoolBadge value={u.enabled} yes="Hoạt động" no="Đã khoá" />),
          dateCol('Ngày tạo', (u) => u.created_at, true),
        ]}
        data={list.data?.data}
        isLoading={list.isLoading}
        isFetching={list.isFetching}
        error={list.error}
        onRetry={() => list.refetch()}
        onRowClick={(u) => navigate(`/admin/users/${u.id}`)}
        pagination={{ page, pageSize, total: list.data?.total ?? 0, onChange: set }}
      />
    </>
  )
}

export function UserDetailPage() {
  const { id } = useParams()
  const u = users.useOne(id)
  if (u.isLoading) return <PageSkeleton />
  if (isApiError(u.error) && u.error.status === 404) return <NotFound />
  if (!u.data) return <ErrorAlert error={u.error} onRetry={() => u.refetch()} />
  return (
    <div className="space-y-(--gap)">
      <PageHeader title={u.data.full_name} description={u.data.email} />
      <Section>
        <FieldGrid
          fields={[
            { label: 'Email', value: u.data.email },
            { label: 'Vai trò', value: roles(u.data) },
            { label: 'Trạng thái', value: <BoolBadge value={u.data.enabled} yes="Hoạt động" no="Đã khoá" /> },
            { label: 'Ngày tạo', value: formatDateTime(u.data.created_at) },
          ]}
        />
      </Section>
    </div>
  )
}

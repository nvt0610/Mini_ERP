import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { PageSkeleton } from '@/components/erp/states'
import { useAuth } from './auth-context'
import type { Perm } from './permissions'
import { Forbidden } from '@/app/layout/ErrorPages'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const loc = useLocation()
  if (status === 'loading')
    return (
      <div className="p-8">
        <PageSkeleton />
      </div>
    )
  if (status === 'anonymous') {
    const next = loc.pathname + loc.search
    return <Navigate to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} replace />
  }
  return children
}

/** Thiếu quyền → trang 403 tại chỗ (không gọi API của trang). */
export function RequirePerm({ perm, children }: { perm: Perm; children: ReactNode }) {
  const { can } = useAuth()
  return can(perm) ? children : <Forbidden />
}

import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { client, unwrap } from '@/api/client'
import { cleanQuery } from '@/api/resource'
import type { ListQuery } from '@/api/types'

export type RegisterQuery = ListQuery<'/api/reports/sales-register'>

export function fetchRegister(kind: 'sales' | 'purchase', q: RegisterQuery) {
  return unwrap(
    kind === 'sales'
      ? client.GET('/api/reports/sales-register', { params: { query: q } })
      : client.GET('/api/reports/purchase-register', { params: { query: q } }),
  )
}

export function useRegister(kind: 'sales' | 'purchase', q: RegisterQuery) {
  return useQuery({
    queryKey: [`${kind}-register`, cleanQuery(q)],
    queryFn: () => fetchRegister(kind, q),
    placeholderData: keepPreviousData,
  })
}

/** Chạy kiểm tra toàn vẹn khi bấm nút (không tự chạy khi mở trang). */
export function useIntegrityCheck() {
  return useMutation({ mutationFn: () => unwrap(client.GET('/api/reports/integrity')) })
}

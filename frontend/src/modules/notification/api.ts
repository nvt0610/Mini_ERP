import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { client, unwrap } from '@/api/client'
import { cleanQuery } from '@/api/resource'
import type { ListQuery } from '@/api/types'

export type NotificationQuery = ListQuery<'/api/notifications'>

export function useNotifications(q: NotificationQuery, opts: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: ['notifications', cleanQuery(q)],
    queryFn: () => unwrap(client.GET('/api/notifications', { params: { query: q } })),
    placeholderData: keepPreviousData,
    // Chuông: poll 60s + khi tab focus lại (không có WebSocket — Overview mục 4).
    refetchInterval: opts.poll ? 60_000 : false,
    refetchOnWindowFocus: true,
  })
}

export function useMarkRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(client.POST('/api/notifications/{id}/read', { params: { path: { id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

export function useMarkAllRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(client.POST('/api/notifications/read-all')),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

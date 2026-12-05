import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { client, unwrap } from './client'
import { RELATED } from './invalidation'
import type { ApiPath, IPage, S } from './types'

type Init = { params?: { query?: object }; body?: unknown }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Res = Promise<{ data?: any; error?: unknown; response: Response }>
/** openapi-fetch không kiểm path động `${base}/${id}`; type đúng do generic của resource() quyết định. */
const loose = client as unknown as Record<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', (p: string, i?: Init) => Res>

/** Bỏ giá trị rỗng để URL gọn: undefined, null, '', mảng rỗng. */
export function cleanQuery(q: object | undefined): Record<string, unknown> | undefined {
  if (!q) return undefined
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue
    out[k] = v
  }
  return out
}

export function invalidateResource(qc: QueryClient, key: string): Promise<unknown> {
  return Promise.all([key, ...(RELATED[key] ?? [])].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

export interface IResourceOptions {
  /** Khoá cache, trùng tên trong invalidation.ts. */
  key: string
  /** Master dùng PATCH, chứng từ dùng PUT. */
  update?: 'PUT' | 'PATCH'
}

/**
 * Hook CRUD cho một resource REST. Ví dụ:
 *   const po = resource<S['PurchaseOrderView'], ListQuery<'/api/purchase-orders'>, S['PurchaseOrderDto']>(
 *     '/api/purchase-orders', { key: 'purchase-orders', update: 'PUT' })
 */
export function resource<TView, TQuery extends object = object, TCreate = unknown, TUpdate = TCreate>(
  base: ApiPath,
  { key, update = 'PATCH' }: IResourceOptions,
) {
  const keys = {
    all: [key] as const,
    list: (q?: TQuery) => [key, 'list', cleanQuery(q) ?? {}] as const,
    detail: (id: string) => [key, 'detail', id] as const,
    connections: (id: string) => [key, 'connections', id] as const,
  }

  const listOptions = (q?: TQuery) =>
    queryOptions({
      queryKey: keys.list(q),
      queryFn: () => unwrap<IPage<TView>>(loose.GET(base, { params: { query: cleanQuery(q) } })),
      placeholderData: keepPreviousData,
    })

  const detailOptions = (id: string) =>
    queryOptions({
      queryKey: keys.detail(id),
      queryFn: () => unwrap<TView>(loose.GET(`${base}/${id}`)),
    })

  function useMutate<TVars, TOut>(fn: (v: TVars) => Promise<TOut>) {
    const qc = useQueryClient()
    return useMutation({ mutationFn: fn, onSuccess: () => invalidateResource(qc, key) })
  }

  return {
    key,
    base,
    keys,
    listOptions,
    detailOptions,
    useList: (q?: TQuery, enabled = true) => useQuery({ ...listOptions(q), enabled }),
    useOne: (id: string | undefined) => useQuery({ ...detailOptions(id ?? ''), enabled: !!id }),
    useConnections: (id: string | undefined) =>
      useQuery({
        queryKey: keys.connections(id ?? ''),
        queryFn: () => unwrap<S['ConnectionsView']>(loose.GET(`${base}/${id}/connections`)),
        enabled: !!id,
      }),
    useCreate: () => useMutate((body: TCreate) => unwrap<TView>(loose.POST(base, { body }))),
    useUpdate: () =>
      useMutate(({ id, body }: { id: string; body: TUpdate }) => unwrap<TView>(loose[update](`${base}/${id}`, { body }))),
    useRemove: () => useMutate((id: string) => unwrap<void>(loose.DELETE(`${base}/${id}`))),
    /** POST /<base>/:id/<action> — submit, cancel, close, reopen. */
    useAction: (action: string) => useMutate((id: string) => unwrap<TView>(loose.POST(`${base}/${id}/${action}`))),
  }
}

export type Resource<TView, TQuery extends object = object> = ReturnType<typeof resource<TView, TQuery>>

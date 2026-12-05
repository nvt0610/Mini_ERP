import createClient, { type Middleware } from 'openapi-fetch'
import { ApiError } from './errors'
import type { paths } from './schema'
import { tokenStore } from './token-store'

/** Gốc backend; trống = cùng origin (Vite proxy /api). Path trong schema đã có tiền tố /api. */
export const API_ORIGIN = import.meta.env.VITE_API_ORIGIN ?? ''

const NO_AUTH = ['/api/auth/login', '/api/auth/refresh', '/api/auth/logout']

// ── Refresh dùng chung 1 promise: 3 request cùng 401 chỉ gọi /auth/refresh 1 lần.
// (2 refresh song song với cùng token → backend coi là token bị lộ và thu hồi mọi phiên.)
let refreshing: Promise<boolean> | null = null

export function refreshOnce(): Promise<boolean> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null
  })
  return refreshing
}

async function doRefresh(): Promise<boolean> {
  const refresh_token = tokenStore.getRefresh()
  if (!refresh_token) return false
  try {
    const res = await fetch(`${API_ORIGIN}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token }),
    })
    if (!res.ok) {
      // Chỉ bỏ token khi backend từ chối nó. 429 (giới hạn tần suất) / 5xx: giữ token, thử lại sau.
      if (res.status === 400 || res.status === 401 || res.status === 403) tokenStore.clear()
      return false
    }
    const body = (await res.json()) as { access_token: string; refresh_token: string }
    tokenStore.set(body.access_token, body.refresh_token)
    return true
  } catch {
    return false // mất mạng: giữ refresh token, để lần sau thử lại
  }
}

const pending = new WeakMap<Request, Request>()

const authMiddleware: Middleware = {
  onRequest({ request }) {
    const path = new URL(request.url).pathname
    if (NO_AUTH.some((p) => path.endsWith(p))) return request
    const token = tokenStore.getAccess()
    if (token) request.headers.set('Authorization', `Bearer ${token}`)
    pending.set(request, request.clone()) // để thử lại sau refresh (body đã bị đọc)
    return request
  },
  async onResponse({ request, response }) {
    const retry = pending.get(request)
    pending.delete(request)
    if (response.status !== 401 || !retry) return response
    if (!(await refreshOnce())) return response
    retry.headers.set('Authorization', `Bearer ${tokenStore.getAccess()}`)
    return fetch(retry)
  },
}

export const client = createClient<paths>({ baseUrl: API_ORIGIN })
client.use(authMiddleware)

/** Lấy data hoặc ném ApiError. Mọi hook gọi API đi qua đây. */
export async function unwrap<T>(
  p: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  let r: { data?: T; error?: unknown; response: Response }
  try {
    r = await p
  } catch {
    throw ApiError.network()
  }
  if (!r.response.ok) throw ApiError.from(r.response.status, r.error)
  return r.data as T
}

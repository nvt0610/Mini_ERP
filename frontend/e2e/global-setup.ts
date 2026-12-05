// Dùng ADMIN (E2E_ADMIN_*) tạo/cập nhật user QA mỗi role qua API, mật khẩu = E2E_ADMIN_PASSWORD.
// Không đụng tới tài khoản demo của seed.
import { QA_USERS } from './helpers'

const API = process.env.E2E_API_URL ?? 'http://localhost:3000'

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    },
  })
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status} ${await res.text()}`)
  return (res.status === 204 ? undefined : await res.json()) as T
}

export default async function globalSetup() {
  const email = process.env.E2E_ADMIN_EMAIL
  const password = process.env.E2E_ADMIN_PASSWORD
  if (!email || !password) return // test tự skip

  const { access_token: token } = await call<{ access_token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  for (const u of QA_USERS) {
    const found = await call<{ data: { id: string; email: string }[] }>(
      `/api/users?page_size=100`,
      { token },
    )
    const existing = found.data.find((x) => x.email === u.email)
    if (!existing) {
      await call('/api/users', {
        method: 'POST',
        token,
        body: JSON.stringify({ email: u.email, full_name: u.name, password, roles: [u.role] }),
      })
      continue
    }
    await call(`/api/users/${existing.id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ full_name: u.name, roles: [u.role], enabled: true }),
    })
    await call(`/api/users/${existing.id}/password`, { method: 'PUT', token, body: JSON.stringify({ password }) })
  }
}

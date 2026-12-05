import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { client, refreshOnce, unwrap } from '@/api/client'
import { tokenStore } from '@/api/token-store'
import type { AuthUser } from '@/api/types'
import { AuthContext, type AuthStatus, type IAuthContext } from './auth-context'
import { can } from './permissions'

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')

  const forget = useCallback(() => {
    tokenStore.clear()
  }, [])

  // Refresh hỏng / logout ở bất kỳ đâu → về trạng thái khách, xoá cache.
  useEffect(() => {
    const off = tokenStore.onClear(() => {
      setUser(null)
      setStatus('anonymous')
      qc.clear()
    })
    return () => {
      off()
    }
  }, [qc])

  const reloadMe = useCallback(async () => {
    const me = await unwrap(client.GET('/api/auth/me'))
    setUser(me)
    setStatus('authenticated')
  }, [])

  // F5: khôi phục phiên bằng refresh token trong localStorage.
  useEffect(() => {
    let alive = true
    ;(async () => {
      if (tokenStore.getRefresh() && (await refreshOnce())) {
        try {
          const me = await unwrap(client.GET('/api/auth/me'))
          if (alive) {
            setUser(me)
            setStatus('authenticated')
          }
          return
        } catch {
          /* rơi xuống anonymous */
        }
      }
      if (alive) setStatus('anonymous')
    })()
    return () => {
      alive = false
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const r = await unwrap(client.POST('/api/auth/login', { body: { email, password } }))
    tokenStore.set(r.access_token, r.refresh_token)
    setUser(r.user)
    setStatus('authenticated')
    return r.user
  }, [])

  const logout = useCallback(async () => {
    const refresh_token = tokenStore.getRefresh()
    if (refresh_token) await client.POST('/api/auth/logout', { body: { refresh_token } }).catch(() => undefined)
    tokenStore.clear()
  }, [])

  const value = useMemo<IAuthContext>(
    () => ({
      status,
      user,
      login,
      logout,
      reloadMe,
      forget,
      can: (perm, action = 'read') => can(user?.roles, perm, action),
    }),
    [status, user, login, logout, reloadMe, forget],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

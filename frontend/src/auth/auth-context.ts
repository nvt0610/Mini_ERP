import { createContext, useContext } from 'react'
import type { AuthUser } from '@/api/types'
import type { Action, Perm } from './permissions'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

export interface IAuthContext {
  status: AuthStatus
  user: AuthUser | null
  login: (email: string, password: string) => Promise<AuthUser>
  logout: () => Promise<void>
  /** Gọi lại /auth/me (sau 403 hoặc khi ADMIN đổi role chính mình). */
  reloadMe: () => Promise<void>
  /** Xoá phiên phía FE (sau đổi mật khẩu: backend đã thu hồi mọi phiên). */
  forget: () => void
  can: (perm: Perm, action?: Action) => boolean
}

export const AuthContext = createContext<IAuthContext | null>(null)

export function useAuth(): IAuthContext {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải nằm trong AuthProvider')
  return ctx
}

// Access token trong bộ nhớ; refresh token trong localStorage (backend nhận qua body, không cookie).
const REFRESH_KEY = 'erp.refresh_token'

let accessToken: string | null = null
const listeners = new Set<() => void>()

export const tokenStore = {
  getAccess: () => accessToken,
  getRefresh: () => localStorage.getItem(REFRESH_KEY),
  set(access: string, refresh: string) {
    accessToken = access
    localStorage.setItem(REFRESH_KEY, refresh)
  },
  /** Xoá token và báo cho AuthProvider (vd. refresh thất bại → về trang đăng nhập). */
  clear() {
    accessToken = null
    localStorage.removeItem(REFRESH_KEY)
    listeners.forEach((l) => l())
  },
  onClear(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
}

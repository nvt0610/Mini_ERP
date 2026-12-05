import { toast } from 'sonner'
import { isApiError } from './errors'

// Xử lý lỗi chung cho mọi query/mutation (erp-frontend-conventions mục 6).
// 400/409 do từng form hiện (ErrorAlert); ở đây chỉ lo 403, 429, mất mạng.
let onForbidden: () => void = () => {}

export function setForbiddenHandler(fn: () => void) {
  onForbidden = fn
}

let lastToast = 0
function once(fn: () => void) {
  const now = Date.now()
  if (now - lastToast < 3000) return // nhiều query lỗi cùng lúc → 1 toast
  lastToast = now
  fn()
}

export function handleGlobalError(e: unknown) {
  if (!isApiError(e)) return
  if (e.status === 403) {
    once(() => toast.error('Bạn không có quyền thực hiện thao tác này'))
    onForbidden() // role có thể vừa bị đổi → tải lại quyền
  } else if (e.status === 429) once(() => toast.error(e.message))
  else if (e.status === 0) once(() => toast.error(e.message))
}

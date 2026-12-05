import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'

export type UrlValue = string | string[] | undefined

/**
 * Bộ lọc danh sách nằm trên URL (F5 / chia sẻ link giữ nguyên).
 * - page, page_size → number; key trong `arrays` → string[] (status nhiều giá trị); còn lại string.
 * - Đổi filter khác page → tự về trang 1.
 */
export function useUrlQuery(opts: { arrays?: string[]; defaults?: Record<string, UrlValue> } = {}) {
  const [params, setParams] = useSearchParams()
  const arrays = useMemo(() => opts.arrays ?? [], [opts.arrays])
  const defaults = opts.defaults

  const query = useMemo(() => {
    const q: Record<string, UrlValue> = { ...defaults }
    for (const key of new Set(params.keys())) {
      q[key] = arrays.includes(key) ? params.getAll(key) : (params.get(key) ?? undefined)
    }
    return q
  }, [params, arrays, defaults])

  const page = Number(query.page ?? 1) || 1
  const pageSize = Number(query.page_size ?? 20) || 20

  const set = useCallback(
    (patch: Record<string, UrlValue | number>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            next.delete(k)
            if (Array.isArray(v)) v.forEach((x) => next.append(k, x))
            else if (v !== undefined && v !== '') next.set(k, String(v))
          }
          if (!('page' in patch)) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  return { query, page, pageSize, set }
}

/** Lấy string đơn từ UrlValue. */
export function str(v: UrlValue): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

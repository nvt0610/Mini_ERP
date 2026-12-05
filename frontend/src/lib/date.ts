// Backend lưu UTC; hiển thị theo giờ Việt Nam. posting_date là @db.Date (00:00 UTC của ngày nghiệp vụ).
import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'

export const APP_TZ = 'Asia/Ho_Chi_Minh'

function parse(v: string | Date | null | undefined): Date | null {
  if (!v) return null
  const d = typeof v === 'string' ? new Date(v) : v
  return Number.isNaN(d.getTime()) ? null : d
}

/** Ngày nghiệp vụ (posting_date, due_date…): lấy phần ngày UTC, không đổi múi giờ. */
export function formatDate(v: string | Date | null | undefined): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    const [y, m, d] = v.slice(0, 10).split('-')
    return `${d}/${m}/${y}`
  }
  const d = parse(v)
  return d ? format(new TZDate(d, APP_TZ), 'dd/MM/yyyy') : ''
}

/** Thời điểm (created_at, posting_datetime…): đổi sang giờ VN. */
export function formatDateTime(v: string | Date | null | undefined): string {
  const d = parse(v)
  return d ? format(new TZDate(d, APP_TZ), 'dd/MM/yyyy HH:mm') : ''
}

/** Hôm nay theo giờ VN, dạng YYYY-MM-DD (gửi filter from_date/to_date). */
export function todayIso(now: Date = new Date()): string {
  return format(new TZDate(now, APP_TZ), 'yyyy-MM-dd')
}

export function firstDayOfMonthIso(now: Date = new Date()): string {
  return format(new TZDate(now, APP_TZ), 'yyyy-MM-01')
}

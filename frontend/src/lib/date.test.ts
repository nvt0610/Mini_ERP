import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, todayIso } from './date'

describe('date (giờ Việt Nam)', () => {
  it('ngày nghiệp vụ giữ nguyên phần ngày', () => {
    expect(formatDate('2026-12-05T00:00:00.000Z')).toBe('05/12/2026')
    expect(formatDate('2026-01-31')).toBe('31/01/2026')
    expect(formatDate(null)).toBe('')
  })
  it('thời điểm đổi sang UTC+7', () => {
    expect(formatDateTime('2026-12-04T18:30:00.000Z')).toBe('05/12/2026 01:30')
  })
  it('hôm nay theo giờ VN (UTC 20:00 = sáng hôm sau ở VN)', () => {
    expect(todayIso(new Date('2026-12-04T20:00:00Z'))).toBe('2026-12-05')
  })
})

/**
 * Ngày nghiệp vụ (posting_date). DB lưu thời gian UTC, nhưng "hôm nay" của chứng từ
 * tính theo múi giờ doanh nghiệp — nếu không, chứng từ submit lúc 0h–7h giờ VN
 * sẽ mang ngày hôm trước.
 */
export const BUSINESS_TIMEZONE = process.env.APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh';

/** Ngày hôm nay theo múi giờ doanh nghiệp, dạng YYYY-MM-DD. */
export function businessDateString(now = new Date()): string {
  // en-CA định dạng sẵn YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Giá trị cho cột @db.Date: 00:00 UTC của ngày nghiệp vụ hôm nay. */
export function businessToday(now = new Date()): Date {
  return new Date(`${businessDateString(now)}T00:00:00Z`);
}

/** Độ lệch (ms) của múi giờ doanh nghiệp so với UTC tại thời điểm `at`. */
function tzOffsetMs(at: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: BUSINESS_TIMEZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - at.getTime();
}

/** Thời điểm 00:00 của ngày `date` (YYYY-MM-DD) theo giờ doanh nghiệp, dạng UTC — dùng lọc timestamp. */
export function businessDayStart(date: string): Date {
  const utcMidnight = new Date(`${date}T00:00:00Z`);
  return new Date(utcMidnight.getTime() - tzOffsetMs(utcMidnight));
}

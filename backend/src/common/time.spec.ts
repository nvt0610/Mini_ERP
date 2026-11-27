import { businessDateString, businessDayStart, businessToday } from './time';

describe('ngày nghiệp vụ (Asia/Ho_Chi_Minh)', () => {
  it('23:30 UTC ngày 26 = 06:30 sáng 27 giờ VN → ngày 27', () => {
    expect(businessDateString(new Date('2026-11-26T23:30:00Z'))).toBe(
      '2026-11-27',
    );
  });

  it('16:59 UTC ngày 27 = 23:59 giờ VN → vẫn ngày 27', () => {
    expect(businessDateString(new Date('2026-11-27T16:59:00Z'))).toBe(
      '2026-11-27',
    );
  });

  it('businessToday trả 00:00 UTC của ngày đó (hợp cột @db.Date)', () => {
    expect(businessToday(new Date('2026-11-26T23:30:00Z')).toISOString()).toBe(
      '2026-11-27T00:00:00.000Z',
    );
  });

  it('businessDayStart: 00:00 ngày 27 giờ VN = 17:00 UTC ngày 26', () => {
    expect(businessDayStart('2026-11-27').toISOString()).toBe(
      '2026-11-26T17:00:00.000Z',
    );
  });
});

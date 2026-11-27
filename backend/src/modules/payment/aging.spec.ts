import { Prisma } from '@prisma/client';
import { ageInDays, agingByParty, OpenInvoice } from './aging';

const d = (v: number) => new Prisma.Decimal(v);
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const today = day('2026-11-27');
const inv = (
  party: string,
  amount: number,
  posting: string,
  due: string | null = null,
): OpenInvoice => ({
  party_id: party,
  outstanding_amount: d(amount),
  posting_date: day(posting),
  due_date: due ? day(due) : null,
});

describe('tuổi nợ', () => {
  it('tính từ hạn thanh toán; không có hạn thì từ ngày chứng từ; chưa tới hạn = 0', () => {
    expect(ageInDays(inv('A', 1, '2026-10-01', '2026-11-17'), today)).toBe(10);
    expect(ageInDays(inv('A', 1, '2026-11-07'), today)).toBe(20);
    expect(ageInDays(inv('A', 1, '2026-11-20', '2026-12-31'), today)).toBe(0);
  });

  it('chia nhóm 0–30 / 31–60 / >60 theo đối tác, bỏ hoá đơn đã trả hết, sắp nợ nhiều trước', () => {
    const rows = agingByParty(
      [
        inv('A', 100, '2026-11-20'), // 7 ngày
        inv('A', 200, '2026-10-12'), // 46 ngày
        inv('A', 300, '2026-08-01'), // 118 ngày
        inv('B', 1000, '2026-10-28'), // 30 ngày → vẫn 0–30
        inv('B', 0, '2026-01-01'), // đã trả hết
      ],
      today,
    );
    expect(
      rows.map((r) => ({
        party: r.party_id,
        n: r.invoice_count,
        total: r.outstanding.toString(),
        b: [r.range_0_30, r.range_31_60, r.range_61_plus].map(String),
        oldest: r.oldest_age_days,
      })),
    ).toEqual([
      { party: 'B', n: 1, total: '1000', b: ['1000', '0', '0'], oldest: 30 },
      { party: 'A', n: 3, total: '600', b: ['100', '200', '300'], oldest: 118 },
    ]);
  });
});

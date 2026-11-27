import { Prisma } from '@prisma/client';
import {
  applyIncoming,
  applyOutgoing,
  BinState,
  NegativeStockError,
  reverseEntry,
  ZERO,
} from './valuation';

const d = (v: number | string) => new Prisma.Decimal(v);
const empty: BinState = { qty: ZERO, rate: ZERO, value: ZERO };
const show = (s: BinState) => ({
  qty: s.qty.toString(),
  rate: s.rate.toString(),
  value: s.value.toString(),
});

describe('Moving Average', () => {
  it('nhập 10 @100 rồi 10 @200 → giá 150, giá trị 3000', () => {
    const a = applyIncoming(empty, d(10), d(100));
    const b = applyIncoming(a.next, d(10), d(200));
    expect(show(b.next)).toEqual({ qty: '20', rate: '150', value: '3000' });
    expect(b.valueDiff.toString()).toBe('2000');
  });

  it('xuất theo giá bình quân không đổi giá bình quân', () => {
    const s = { qty: d(20), rate: d(150), value: d(3000) };
    const m = applyOutgoing(s, d(5));
    expect(show(m.next)).toEqual({ qty: '15', rate: '150', value: '2250' });
    expect(m.rate.toString()).toBe('150');
    expect(m.valueDiff.toString()).toBe('-750');
  });

  it('xuất hết → giá trị 0, giữ giá bình quân', () => {
    const m = applyOutgoing({ qty: d(3), rate: d(10), value: d(30) }, d(3));
    expect(show(m.next)).toEqual({ qty: '0', rate: '10', value: '0' });
  });

  it('xuất vượt tồn → NegativeStockError, kể cả khi tồn 0', () => {
    expect(() =>
      applyOutgoing({ qty: d(2), rate: d(10), value: d(20) }, d(3)),
    ).toThrow(NegativeStockError);
    expect(() => applyOutgoing(empty, d(1))).toThrow(NegativeStockError);
  });

  it('xuất theo giá chỉ định (trả hàng mua) làm đổi giá bình quân phần còn lại', () => {
    // tồn 20 @150 (3000). Trả 10 theo giá gốc 100 → còn 10, giá trị 2000 → bình quân 200
    const m = applyOutgoing(
      { qty: d(20), rate: d(150), value: d(3000) },
      d(10),
      d(100),
    );
    expect(show(m.next)).toEqual({ qty: '10', rate: '200', value: '2000' });
    expect(m.valueDiff.toString()).toBe('-1000');
  });

  it('làm tròn theo cột DB: rate 6 số lẻ, value 2 số lẻ', () => {
    const a = applyIncoming(empty, d(3), d(10));
    const b = applyIncoming(a.next, d(1), d(11));
    // (30 + 11) / 4 = 10.25 ; thử số lẻ vô hạn: 3 @ 10 + 3 @ 11 + 1 @ 10 = 73 / 7
    const c = applyIncoming(
      applyIncoming(applyIncoming(empty, d(3), d(10)).next, d(3), d(11)).next,
      d(1),
      d(10),
    );
    expect(b.next.rate.toString()).toBe('10.25');
    expect(show(c.next)).toEqual({
      qty: '7',
      rate: '10.428571',
      value: '73',
    });
  });

  it('nhập rồi huỷ (reverse) → về đúng trạng thái trước', () => {
    const before = { qty: d(10), rate: d(100), value: d(1000) };
    const m = applyIncoming(before, d(10), d(200));
    const back = reverseEntry(m.next, d(10), m.valueDiff);
    expect(show(back.next)).toEqual(show(before));
  });

  it('huỷ chứng từ nhập khi hàng đã xuất hết → NegativeStockError', () => {
    const m = applyIncoming(empty, d(10), d(100));
    const out = applyOutgoing(m.next, d(10));
    expect(() => reverseEntry(out.next, d(10), m.valueDiff)).toThrow(
      NegativeStockError,
    );
  });
});

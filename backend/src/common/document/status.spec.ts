import { Prisma } from '@prisma/client';
import {
  grandTotal,
  invoiceStatus,
  lineAmount,
  percent,
  purchaseOrderStatus,
  salesOrderStatus,
  stockDocStatus,
} from './status';

const d = (v: number | string) => new Prisma.Decimal(v);
const day = (s: string) => new Date(`${s}T00:00:00Z`);

describe('percent', () => {
  it('Σ min(done, qty) / Σ qty', () => {
    expect(
      percent([
        { done: d(5), qty: d(10) },
        { done: d(10), qty: d(10) },
      ]).toString(),
    ).toBe('75');
  });
  it('nhận vượt trên 1 dòng không bù cho dòng khác', () => {
    expect(
      percent([
        { done: d(20), qty: d(10) },
        { done: d(0), qty: d(10) },
      ]).toString(),
    ).toBe('50');
  });
  it('số âm (sau trả hàng) tính là 0; không có dòng → 0', () => {
    expect(percent([{ done: d(-1), qty: d(10) }]).toString()).toBe('0');
    expect(percent([]).toString()).toBe('0');
  });
  it('làm tròn 2 số lẻ', () => {
    expect(percent([{ done: d(1), qty: d(3) }]).toString()).toBe('33.33');
  });
});

describe('order status', () => {
  it.each([
    [0, 0, 'To Receive and Bill'],
    [50, 0, 'To Receive and Bill'],
    [100, 0, 'To Bill'],
    [0, 100, 'To Receive'],
    [100, 100, 'Completed'],
  ])('PO received %s%% billed %s%% → %s', (r, b, s) => {
    expect(purchaseOrderStatus(d(r), d(b))).toBe(s);
  });
  it('SO dùng nhãn Deliver', () => {
    expect(salesOrderStatus(d(0), d(0))).toBe('To Deliver and Bill');
    expect(salesOrderStatus(d(100), d(0))).toBe('To Bill');
    expect(salesOrderStatus(d(0), d(100))).toBe('To Deliver');
  });
});

describe('stockDocStatus', () => {
  const base = { is_return: false, per_billed: d(0), per_returned: d(0) };
  it.each([
    [base, 'To Bill'],
    [{ ...base, per_billed: d(100) }, 'Completed'],
    [{ ...base, per_billed: d(100), per_returned: d(100) }, 'Return Issued'],
    [{ ...base, is_return: true }, 'Return'],
  ])('%j → %s', (doc, s) => {
    expect(stockDocStatus(doc)).toBe(s);
  });
});

describe('invoiceStatus', () => {
  const today = day('2026-11-27');
  const inv = (outstanding: number, due: string | null) => ({
    grand_total: d(100),
    outstanding_amount: d(outstanding),
    due_date: due ? day(due) : null,
    today,
  });
  it.each([
    [inv(100, null), 'Unpaid'],
    [inv(40, null), 'Partly Paid'],
    [inv(0, '2026-01-01'), 'Paid'],
    [inv(40, '2026-11-26'), 'Overdue'],
    [inv(100, '2026-11-27'), 'Unpaid'],
  ])('%#: → %s', (i, s) => {
    expect(invoiceStatus(i)).toBe(s);
  });
});

describe('tiền dòng', () => {
  it('amount = qty × rate làm tròn 2 số; grand_total = Σ', () => {
    const a = lineAmount(d('3'), d('33.333'));
    expect(a.toString()).toBe('100');
    expect(grandTotal([{ amount: a }, { amount: d('0.5') }]).toString()).toBe(
      '100.5',
    );
  });
});

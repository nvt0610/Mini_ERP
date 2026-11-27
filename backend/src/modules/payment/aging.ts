import { Prisma } from '@prisma/client';

/**
 * Tuổi nợ (Overview 5.9: Accounts Receivable / Payable, nhóm 0–30, 31–60, >60 ngày).
 * Tuổi = số ngày từ hạn thanh toán (không có hạn thì từ ngày chứng từ) tới hôm nay;
 * chưa tới hạn tính vào nhóm 0–30. Hàm thuần — unit test ở aging.spec.ts.
 */
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface OpenInvoice {
  party_id: string;
  outstanding_amount: Decimal;
  posting_date: Date;
  due_date: Date | null;
}

export interface AgingRow {
  party_id: string;
  invoice_count: number;
  outstanding: Decimal;
  range_0_30: Decimal;
  range_31_60: Decimal;
  range_61_plus: Decimal;
  /** Số ngày của hoá đơn nợ lâu nhất */
  oldest_age_days: number;
}

export function ageInDays(inv: OpenInvoice, today: Date): number {
  const base = inv.due_date ?? inv.posting_date;
  return Math.max(0, Math.round((today.getTime() - base.getTime()) / DAY_MS));
}

/** Gộp theo đối tác, sắp nợ nhiều nhất trước. */
export function agingByParty(invoices: OpenInvoice[], today: Date): AgingRow[] {
  const rows = new Map<string, AgingRow>();
  for (const inv of invoices) {
    if (!inv.outstanding_amount.gt(0)) continue;
    const row = rows.get(inv.party_id) ?? {
      party_id: inv.party_id,
      invoice_count: 0,
      outstanding: new D(0),
      range_0_30: new D(0),
      range_31_60: new D(0),
      range_61_plus: new D(0),
      oldest_age_days: 0,
    };
    const age = ageInDays(inv, today);
    const amt = inv.outstanding_amount;
    row.invoice_count += 1;
    row.outstanding = row.outstanding.plus(amt);
    if (age <= 30) row.range_0_30 = row.range_0_30.plus(amt);
    else if (age <= 60) row.range_31_60 = row.range_31_60.plus(amt);
    else row.range_61_plus = row.range_61_plus.plus(amt);
    row.oldest_age_days = Math.max(row.oldest_age_days, age);
    rows.set(inv.party_id, row);
  }
  return [...rows.values()].sort((a, b) =>
    b.outstanding.comparedTo(a.outstanding),
  );
}

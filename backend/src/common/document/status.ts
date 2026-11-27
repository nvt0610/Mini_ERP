import { Prisma } from '@prisma/client';
import {
  InvoiceStatus,
  PurchaseOrderStatus,
  SalesOrderStatus,
  StockDocStatus,
} from '../erp-enums';

/**
 * Tính per_* và status — hàm thuần (skill erp-document-lifecycle mục 6).
 * Status là giá trị dẫn xuất: chỉ các hàm này được quyết định.
 */
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const HUNDRED = new D(100);

export interface Progress {
  /** Số đã làm (received/delivered/billed/returned) */
  done: Decimal;
  /** Số đặt trên dòng (dương) */
  qty: Decimal;
}

/** Σ min(max(done, 0), qty) / Σ qty × 100, làm tròn 2 số lẻ. */
export function percent(lines: Progress[]): Decimal {
  const total = lines.reduce((s, l) => s.plus(l.qty.abs()), new D(0));
  if (total.isZero()) return new D(0);
  const done = lines.reduce(
    (s, l) => s.plus(D.min(D.max(l.done, 0), l.qty.abs())),
    new D(0),
  );
  return done.div(total).times(HUNDRED).toDecimalPlaces(2, D.ROUND_HALF_UP);
}

const full = (p: Decimal) => p.gte(HUNDRED);

export function purchaseOrderStatus(
  perReceived: Decimal,
  perBilled: Decimal,
): PurchaseOrderStatus {
  if (full(perReceived) && full(perBilled))
    return PurchaseOrderStatus.COMPLETED;
  if (full(perReceived)) return PurchaseOrderStatus.TO_BILL;
  if (full(perBilled)) return PurchaseOrderStatus.TO_RECEIVE;
  return PurchaseOrderStatus.TO_RECEIVE_AND_BILL;
}

export function salesOrderStatus(
  perDelivered: Decimal,
  perBilled: Decimal,
): SalesOrderStatus {
  if (full(perDelivered) && full(perBilled)) return SalesOrderStatus.COMPLETED;
  if (full(perDelivered)) return SalesOrderStatus.TO_BILL;
  if (full(perBilled)) return SalesOrderStatus.TO_DELIVER;
  return SalesOrderStatus.TO_DELIVER_AND_BILL;
}

/** PR / DN đã submit. */
export function stockDocStatus(doc: {
  is_return: boolean;
  per_billed: Decimal;
  per_returned: Decimal;
}): StockDocStatus {
  if (doc.is_return) return StockDocStatus.RETURN;
  if (full(doc.per_returned)) return StockDocStatus.RETURN_ISSUED;
  if (full(doc.per_billed)) return StockDocStatus.COMPLETED;
  return StockDocStatus.TO_BILL;
}

/** Hoá đơn đã submit. Ưu tiên: Paid > Overdue > Partly Paid > Unpaid. */
export function invoiceStatus(inv: {
  grand_total: Decimal;
  outstanding_amount: Decimal;
  due_date: Date | null;
  /** Ngày nghiệp vụ hôm nay (00:00 UTC của ngày, cùng kiểu với cột @db.Date) */
  today: Date;
}): InvoiceStatus {
  if (inv.outstanding_amount.lte(0)) return InvoiceStatus.PAID;
  if (inv.due_date && inv.due_date < inv.today) return InvoiceStatus.OVERDUE;
  if (inv.outstanding_amount.lt(inv.grand_total))
    return InvoiceStatus.PARTLY_PAID;
  return InvoiceStatus.UNPAID;
}

/** amount = qty × rate (2 số lẻ); grand_total = Σ amount. */
export function lineAmount(qty: Decimal, rate: Decimal): Decimal {
  return qty.times(rate).toDecimalPlaces(2, D.ROUND_HALF_UP);
}

export function grandTotal(lines: { amount: Decimal }[]): Decimal {
  return lines.reduce((s, l) => s.plus(l.amount), new D(0));
}

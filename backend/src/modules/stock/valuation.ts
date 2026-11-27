import { Prisma } from '@prisma/client';

/**
 * Tính giá vốn Moving Average — hàm thuần, không đụng DB (skill stock-ledger mục 3).
 * Làm tròn giống cột DB: qty 3, rate 6, value 2 chữ số, ROUND_HALF_UP.
 */
export type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
export const ZERO: Decimal = new D(0);

export interface BinState {
  qty: Decimal;
  rate: Decimal;
  value: Decimal;
}

export interface Movement {
  next: BinState;
  /** Giá của chính lần nhập/xuất này (nhập: giá nhập; xuất: giá vốn xuất) */
  rate: Decimal;
  /** stock_value_difference */
  valueDiff: Decimal;
}

export class NegativeStockError extends Error {
  constructor(
    readonly available: Decimal,
    readonly required: Decimal,
  ) {
    super('Tồn kho không đủ');
  }
}

const qty = (d: Decimal) => d.toDecimalPlaces(3, D.ROUND_HALF_UP);
const rate = (d: Decimal) => d.toDecimalPlaces(6, D.ROUND_HALF_UP);
const money = (d: Decimal) => d.toDecimalPlaces(2, D.ROUND_HALF_UP);

function finish(prev: BinState, nextQty: Decimal, nextValue: Decimal) {
  if (nextQty.isZero()) {
    // Hết hàng: giá trị về 0, giữ giá bình quân cũ cho lần xuất/nhập sau.
    return { qty: nextQty, rate: prev.rate, value: ZERO };
  }
  return { qty: nextQty, rate: rate(nextValue.div(nextQty)), value: nextValue };
}

/** Nhập `q` (> 0) với giá `inRate`. */
export function applyIncoming(
  prev: BinState,
  q: Decimal,
  inRate: Decimal,
): Movement {
  const nextQty = qty(prev.qty.plus(q));
  const nextValue = money(prev.value.plus(q.times(inRate)));
  const next = finish(prev, nextQty, nextValue);
  return { next, rate: rate(inRate), valueDiff: next.value.minus(prev.value) };
}

/**
 * Xuất `q` (> 0). Không truyền `outRate` → xuất theo giá bình quân hiện tại (không đổi giá bình quân).
 * Có `outRate` (vd. trả hàng mua theo giá PR gốc) → giá bình quân phần còn lại thay đổi.
 */
export function applyOutgoing(
  prev: BinState,
  q: Decimal,
  outRate?: Decimal,
): Movement {
  const nextQty = qty(prev.qty.minus(q));
  if (nextQty.lt(0)) throw new NegativeStockError(prev.qty, q);

  if (!outRate) {
    const nextValue = nextQty.isZero() ? ZERO : money(nextQty.times(prev.rate));
    const next = { qty: nextQty, rate: prev.rate, value: nextValue };
    return { next, rate: prev.rate, valueDiff: nextValue.minus(prev.value) };
  }
  const next = finish(prev, nextQty, money(prev.value.minus(q.times(outRate))));
  return { next, rate: rate(outRate), valueDiff: next.value.minus(prev.value) };
}

/** Đảo ngược một SLE đã ghi (khi cancel chứng từ). */
export function reverseEntry(
  prev: BinState,
  actualQty: Decimal,
  valueDiff: Decimal,
): Movement {
  const nextQty = qty(prev.qty.minus(actualQty));
  if (nextQty.lt(0)) {
    throw new NegativeStockError(prev.qty, actualQty);
  }
  const next = finish(prev, nextQty, money(prev.value.minus(valueDiff)));
  return { next, rate: next.rate, valueDiff: next.value.minus(prev.value) };
}

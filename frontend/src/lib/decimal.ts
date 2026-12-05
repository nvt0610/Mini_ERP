// Tiền/qty là CHUỖI Decimal từ backend. Không parseFloat để tính — dùng decimal.js.
import Decimal from 'decimal.js'

export type DecimalLike = string | number | null | undefined

export function dec(v: DecimalLike): Decimal {
  if (v === null || v === undefined || v === '') return new Decimal(0)
  try {
    return new Decimal(v)
  } catch {
    return new Decimal(0)
  }
}

export function sum(values: DecimalLike[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(dec(v)), new Decimal(0))
}

export function mul(a: DecimalLike, b: DecimalLike): Decimal {
  return dec(a).times(dec(b))
}

const money = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const moneyFrac = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
const qty = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })

/** 1250000.00 → "1.250.000" (giữ số lẻ nếu có). Định dạng trên chuỗi đã làm tròn bằng Decimal. */
export function formatMoney(v: DecimalLike): string {
  const d = dec(v).toDecimalPlaces(2)
  return (d.isInteger() ? money : moneyFrac).format(Number(d.toFixed(2)))
}

export function formatQty(v: DecimalLike): string {
  return qty.format(Number(dec(v).toDecimalPlaces(3).toFixed(3)))
}

/** "45.50" (phần trăm) → "45,5%" */
export function formatPercent(v: DecimalLike): string {
  return `${qty.format(Number(dec(v).toDecimalPlaces(1).toFixed(1)))}%`
}

/** Khớp validator backend (common/validation/decimal.ts): ≤15 chữ số nguyên, tiền ≤2 / qty ≤3 chữ số thập phân. */
export const isDecimalStr = (v: string, scale: number) => new RegExp(`^[0-9]{1,15}([.][0-9]{1,${scale}})?$`).test(v.trim())
export const isMoneyStr = (v: string) => isDecimalStr(v, 2)
export const isQtyStr = (v: string) => isDecimalStr(v, 3)

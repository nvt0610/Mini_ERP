import { describe, expect, it } from 'vitest'
import { dec, formatMoney, formatPercent, formatQty, mul, sum } from './decimal'

// Intl vi-VN dùng dấu chấm ngăn nghìn, dấu phẩy thập phân.
describe('decimal', () => {
  it('cộng không sai số dấu phẩy động', () => {
    expect(sum(['0.1', '0.2']).toString()).toBe('0.3')
    expect(mul('3', '1250000.00').toFixed(2)).toBe('3750000.00')
  })
  it('giá trị rỗng / sai → 0', () => {
    expect(dec(null).toString()).toBe('0')
    expect(dec('').toString()).toBe('0')
    expect(dec('abc').toString()).toBe('0')
  })
  it('định dạng tiền, số lượng, phần trăm', () => {
    expect(formatMoney('1250000.00')).toBe('1.250.000')
    expect(formatMoney('1250.5')).toBe('1.250,5')
    expect(formatQty('12.500')).toBe('12,5')
    expect(formatPercent('45.50')).toBe('45,5%')
  })
})

describe('isMoneyStr / isQtyStr (khớp validator backend)', () => {
  it('giới hạn chữ số lẻ', async () => {
    const { isMoneyStr, isQtyStr } = await import('./decimal')
    expect(isMoneyStr('1250000.25')).toBe(true)
    expect(isMoneyStr('1.255')).toBe(false)
    expect(isQtyStr('1.255')).toBe(true)
    expect(isQtyStr('1.2555')).toBe(false)
    expect(isQtyStr('-1')).toBe(false)
    expect(isQtyStr('1234567890123456')).toBe(false) // 16 chữ số nguyên
  })
})

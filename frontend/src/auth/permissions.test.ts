import { describe, expect, it } from 'vitest'
import { can, MATRIX, type Perm } from './permissions'

describe('can() — khớp docs/MiniERP_Roles.md', () => {
  it('ADMIN được mọi quyền', () => {
    for (const p of Object.keys(MATRIX) as Perm[]) {
      expect(can(['ADMIN'], p, 'read')).toBe(true)
      expect(can(['ADMIN'], p, 'write')).toBe(true)
    }
  })

  it('chưa đăng nhập / không role → không quyền', () => {
    expect(can(undefined, 'common')).toBe(false)
    expect(can([], 'stock-balance')).toBe(false)
  })

  it.each<[Perm, 'read' | 'write', boolean, boolean, boolean]>([
    // perm, action, STOCK, SALES, PURCHASE
    ['item', 'read', true, true, true],
    ['item', 'write', true, false, false],
    ['customer', 'write', false, true, false],
    ['supplier', 'write', false, false, true],
    ['mode-of-payment', 'write', false, false, false],
    ['purchase-order', 'read', true, false, true],
    ['purchase-order', 'write', false, false, true],
    ['purchase-invoice', 'read', false, false, true],
    ['sales-order', 'read', true, true, false],
    ['sales-order', 'write', false, true, false],
    ['sales-invoice', 'read', false, true, false],
    ['payment-receive', 'write', false, true, false],
    ['payment-pay', 'write', false, false, true],
    ['payment-entry', 'read', false, true, true],
    ['stock-entry', 'write', true, false, false],
    ['stock-balance', 'read', true, true, true],
    ['stock-ledger', 'read', true, false, false],
    ['receivable', 'read', false, true, false],
    ['payable', 'read', false, false, true],
    ['user', 'read', false, false, false],
    ['integrity', 'read', false, false, false],
  ])('%s %s → STOCK %s, SALES %s, PURCHASE %s', (perm, action, k, b, m) => {
    expect(can(['STOCK'], perm, action)).toBe(k)
    expect(can(['SALES'], perm, action)).toBe(b)
    expect(can(['PURCHASE'], perm, action)).toBe(m)
  })

  it('nhiều role = hợp quyền', () => {
    expect(can(['STOCK', 'PURCHASE'], 'purchase-order', 'write')).toBe(true)
    expect(can(['STOCK', 'PURCHASE'], 'stock-entry', 'write')).toBe(true)
    expect(can(['STOCK', 'PURCHASE'], 'sales-invoice', 'read')).toBe(false)
  })
})

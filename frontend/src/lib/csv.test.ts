import { describe, expect, it } from 'vitest'
import { fetchAllPages, toCsv } from './csv'

describe('toCsv', () => {
  it('escape dấu phẩy, nháy kép, xuống dòng; null → rỗng', () => {
    const csv = toCsv(
      [
        { header: 'Tên', value: (r: { n: string; v: string | null }) => r.n },
        { header: 'Giá trị', value: (r) => r.v },
      ],
      [
        { n: 'Công ty A, B', v: '1250000.00' },
        { n: 'Nói "xin chào"', v: null },
        { n: 'dòng\nhai', v: '0' },
      ],
    )
    expect(csv).toBe('Tên,Giá trị\r\n"Công ty A, B",1250000.00\r\n"Nói ""xin chào""",\r\n"dòng\nhai",0')
  })
})

describe('fetchAllPages', () => {
  it('gọi tới khi đủ total', async () => {
    const all = Array.from({ length: 250 }, (_, i) => i)
    const pages: number[] = []
    const r = await fetchAllPages(async (page) => {
      pages.push(page)
      return { data: all.slice((page - 1) * 100, page * 100), total: all.length }
    })
    expect(r).toHaveLength(250)
    expect(pages).toEqual([1, 2, 3])
  })
})

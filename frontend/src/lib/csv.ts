// Xuất CSV phía FE. Có BOM để Excel đọc đúng tiếng Việt; số giữ nguyên chuỗi Decimal (không format) để tính tiếp được.
export interface ICsvColumn<T> {
  header: string
  value: (row: T) => string | number | null | undefined
}

function cell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv<T>(columns: ICsvColumn<T>[], rows: T[]): string {
  const lines = [columns.map((c) => cell(c.header)).join(',')]
  for (const r of rows) lines.push(columns.map((c) => cell(c.value(r))).join(','))
  return lines.join('\r\n')
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** Gọi hết các trang (page_size tối đa 100 theo backend). */
export async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<{ data: T[]; total: number }>,
  pageSize = 100,
  maxRows = 10000,
): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; ; page++) {
    const r = await fetchPage(page)
    out.push(...r.data)
    if (r.data.length < pageSize || out.length >= r.total || out.length >= maxRows) return out
  }
}

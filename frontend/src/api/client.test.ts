import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { refreshOnce } from './client'
import { ApiError } from './errors'
import { tokenStore } from './token-store'

describe('refreshOnce', () => {
  beforeEach(() => localStorage.setItem('erp.refresh_token', 'old'))
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('3 request cùng 401 chỉ gọi /auth/refresh 1 lần', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ access_token: 'a2', refresh_token: 'r2' }), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const results = await Promise.all([refreshOnce(), refreshOnce(), refreshOnce()])
    expect(results).toEqual([true, true, true])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(tokenStore.getAccess()).toBe('a2')
    expect(tokenStore.getRefresh()).toBe('r2')
  })

  it('401 → xoá token; 429 → giữ token để thử lại', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })))
    expect(await refreshOnce()).toBe(false)
    expect(tokenStore.getRefresh()).toBe('old')

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))
    expect(await refreshOnce()).toBe(false)
    expect(tokenStore.getRefresh()).toBeNull()
  })
})

describe('ApiError', () => {
  it('message mảng (400) giữ đủ các dòng', () => {
    const e = ApiError.from(400, { statusCode: 400, message: ['a', 'b'] })
    expect(e.messages).toEqual(['a', 'b'])
    expect(e.message).toBe('a')
  })
  it('không có message → câu mặc định theo mã', () => {
    expect(ApiError.from(403, null).messages[0]).toMatch(/quyền/)
  })
})

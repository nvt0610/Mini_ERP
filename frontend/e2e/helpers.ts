import { expect, type Page } from '@playwright/test'

export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? ''
export const PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? ''

/** User QA mỗi role — global-setup tạo, dùng chung mật khẩu với ADMIN test. */
export const QA_USERS = [
  { email: 'qa.kho@minierp.local', name: 'QA Kho', role: 'STOCK' },
  { email: 'qa.banhang@minierp.local', name: 'QA Bán hàng', role: 'SALES' },
  { email: 'qa.muahang@minierp.local', name: 'QA Mua hàng', role: 'PURCHASE' },
] as const

export async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { name: /Xin chào/ })).toBeVisible()
}

/** Thu lỗi console / lỗi JS của trang để assert cuối test. */
export function collectErrors(page: Page) {
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}

import { expect, test } from '@playwright/test'
import { ADMIN_EMAIL, collectErrors, login, PASSWORD, QA_USERS } from './helpers'

// Smoke: mỗi user QA đăng nhập, bấm hết mục menu mình thấy → trang có tiêu đề,
// không 403, không lỗi console; gõ tay route không có quyền → trang 403.
const EXPECT = {
  STOCK: {
    sees: ['Tồn kho', 'Sổ kho', 'Phiếu kho', 'Đơn mua hàng', 'Mặt hàng'],
    hidden: ['Hoá đơn mua', 'Hoá đơn bán', 'Người dùng'],
    forbidden: '/sales-invoices',
  },
  SALES: {
    sees: ['Đơn bán hàng', 'Hoá đơn bán', 'Công nợ phải thu', 'Sổ bán hàng'],
    hidden: ['Đơn mua hàng', 'Sổ kho', 'Người dùng'],
    forbidden: '/stock/ledger',
  },
  PURCHASE: {
    sees: ['Đơn mua hàng', 'Hoá đơn mua', 'Công nợ phải trả', 'Sổ mua hàng'],
    hidden: ['Đơn bán hàng', 'Phiếu kho', 'Người dùng'],
    forbidden: '/admin/users',
  },
}
const USERS = QA_USERS.map((u) => ({ email: u.email, ...EXPECT[u.role] }))

test.describe('smoke theo role', () => {
  test.skip(!PASSWORD, 'Thiếu E2E_ADMIN_PASSWORD')

  for (const u of USERS) {
    test(u.email, async ({ page }) => {
      const errors = collectErrors(page)

      await login(page, u.email)
      const nav = page.getByRole('navigation', { name: 'Menu chính' })
      for (const label of u.sees) await expect(nav.getByRole('link', { name: label })).toBeVisible()
      for (const label of u.hidden) await expect(nav.getByRole('link', { name: label })).toHaveCount(0)

      // Bấm mọi mục menu (điều hướng phía client, không tải lại trang)
      const links = await nav.getByRole('link').all()
      for (const link of links) {
        const name = (await link.textContent())?.trim() ?? ''
        await link.click()
        const main = page.getByRole('main')
        await expect(main.getByRole('heading', { level: 1 }).first(), name).toBeVisible()
        await expect(main.getByText('Bạn không có quyền'), name).toHaveCount(0)
        await expect(main.getByRole('alert'), name).toHaveCount(0)
      }

      // Route gõ tay không có quyền → 403 tại chỗ
      await nav.getByRole('link', { name: 'Trang chủ' }).click()
      await page.evaluate((p) => {
        history.pushState({}, '', p)
        dispatchEvent(new PopStateEvent('popstate'))
      }, u.forbidden)
      await expect(page.getByText('Bạn không có quyền')).toBeVisible()

      expect(errors, errors.join('\n')).toEqual([])
    })
  }
})

test('theme + chế độ tối được giữ sau khi tải lại', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Giao diện' }).click()
  await page.getByRole('button', { name: 'Theme Ngọc lục bảo' }).click()
  await page.getByRole('menuitem', { name: 'Tối' }).click()
  await page.keyboard.press('Escape')
  await page.reload()
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'emerald')
  await expect(html).toHaveClass(/dark/)
})

test('a11y: nhãn form gắn với ô nhập, lỗi đọc được', async ({ page }) => {
  test.skip(!PASSWORD || !ADMIN_EMAIL, 'Thiếu E2E_ADMIN_*')
  await login(page, ADMIN_EMAIL)
  await page.goto('/admin/users/new')
  await page.getByRole('button', { name: 'Tạo người dùng' }).click()
  const email = page.getByRole('textbox', { name: 'Email' })
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  await expect(email).toHaveAccessibleDescription('Email không hợp lệ')
  await expect(page.getByRole('group', { name: 'Vai trò' })).toBeVisible()
})

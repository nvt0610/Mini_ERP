import { expect, test, type Locator, type Page } from '@playwright/test'
import { ADMIN_EMAIL, collectErrors, login, PASSWORD } from './helpers'

// Luồng trọn vòng qua UI (ADMIN): Procure to Pay rồi Order to Cash trên cùng mặt hàng + kho.
// Dùng dữ liệu danh mục của seed demo (chọn bản ghi đầu tiên trong ô chọn).
test.describe.configure({ mode: 'serial' })
test.skip(!ADMIN_EMAIL || !PASSWORD, 'Thiếu E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD')

let item = ''
let warehouse = ''

/** Mở ô chọn và chọn option theo nhãn (trong 20 gợi ý đầu), hoặc option đầu tiên. Trả về nhãn đã chọn. */
async function pick(page: Page, combo: Locator, name?: string): Promise<string> {
  await combo.click()
  const list = page.getByRole('listbox')
  const opt = name ? list.getByRole('option', { name, exact: true }) : list.getByRole('option').first()
  await expect(opt).toBeVisible()
  const label = (await opt.textContent())?.trim() ?? ''
  await opt.click()
  // Chờ popover đóng hẳn, tránh lần pick sau đọc nhầm listbox cũ còn đang animation
  await expect(list).toHaveCount(0)
  return label
}

async function confirmSubmit(page: Page) {
  await page.getByRole('button', { name: 'Submit', exact: true }).first().click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Submit' }).click()
  // Submit xong → hết nút Submit của Draft
  await expect(page.getByRole('button', { name: 'Submit', exact: true })).toHaveCount(0)
}

/** Bấm nút tạo chứng từ tiếp theo → sang Draft mới → Submit. */
async function nextAndSubmit(page: Page, label: string, urlPart: string) {
  await page.getByRole('button', { name: label }).click()
  await page.waitForURL(new RegExp(`${urlPart}/[0-9a-f-]{36}$`))
  await confirmSubmit(page)
}

/** Lập phiếu thu/chi từ hoá đơn (form điền sẵn) → Submit → hoá đơn thành Paid (nhãn "Đã thanh toán"). */
async function payInvoice(page: Page, buttonLabel: string) {
  const invoiceUrl = page.url()
  await page.getByRole('button', { name: buttonLabel }).click()
  await page.waitForURL(/payment-entries\/new/)
  // Phương thức thanh toán: ô chọn duy nhất còn trống
  await pick(page, page.getByRole('main').getByRole('combobox').filter({ hasText: 'Chọn…' }).first())
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await page.waitForURL(/payment-entries\/[0-9a-f-]{36}$/)
  await confirmSubmit(page)
  await page.goto(invoiceUrl)
  await expect(page.getByRole('main').getByText('Đã thanh toán', { exact: true }).first()).toBeVisible()
}

test('Procure to Pay: PO → PR → PINV → phiếu chi', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, ADMIN_EMAIL)
  await page.goto('/purchase-orders/new')
  const main = page.getByRole('main')
  const combos = main.getByRole('combobox')
  await pick(page, combos.nth(0)) // nhà cung cấp
  item = await pick(page, combos.nth(1))
  warehouse = await pick(page, combos.nth(2))
  const row = main.getByRole('row').nth(1)
  await row.getByRole('textbox').nth(0).fill('5')
  await row.getByRole('textbox').nth(1).fill('12000')
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await page.waitForURL(/purchase-orders\/[0-9a-f-]{36}$/)
  await confirmSubmit(page)

  await nextAndSubmit(page, 'Tạo phiếu nhập', 'purchase-receipts')
  await nextAndSubmit(page, 'Tạo hoá đơn mua', 'purchase-invoices')
  await payInvoice(page, 'Tạo phiếu chi')
  expect(errors, errors.join('\n')).toEqual([])
})

test('Order to Cash: SO → DN → SINV → phiếu thu', async ({ page }) => {
  test.skip(!item, 'Cần chạy sau Procure to Pay')
  const errors = collectErrors(page)
  await login(page, ADMIN_EMAIL)
  await page.goto('/sales-orders/new')
  const main = page.getByRole('main')
  const combos = main.getByRole('combobox')
  await pick(page, combos.nth(0)) // khách hàng
  await pick(page, combos.nth(1), item)
  await pick(page, combos.nth(2), warehouse)
  const row = main.getByRole('row').nth(1)
  await row.getByRole('textbox').nth(0).fill('2')
  await row.getByRole('textbox').nth(1).fill('20000')
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await page.waitForURL(/sales-orders\/[0-9a-f-]{36}$/)
  await confirmSubmit(page)

  await nextAndSubmit(page, 'Tạo phiếu xuất', 'delivery-notes')
  await nextAndSubmit(page, 'Tạo hoá đơn bán', 'sales-invoices')
  await payInvoice(page, 'Tạo phiếu thu')
  expect(errors, errors.join('\n')).toEqual([])
})

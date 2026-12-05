import { defineConfig, devices } from '@playwright/test'

// Cần backend chạy sẵn (localhost:3000) với seed demo: npm run seed:demo && npm run seed:demo-docs (trong backend/).
// Mật khẩu tài khoản demo: biến môi trường E2E_PASSWORD (= SEED_DEMO_PASSWORD của backend).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1, // backend giới hạn số lần đăng nhập/phút
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})

import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

// Cần backend chạy sẵn (localhost:3000) với seed demo: npm run seed:demo && npm run seed:demo-docs (trong backend/).
// Tài khoản: E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD (ADMIN, đặt trong .env.local — không commit).
// global-setup dùng ADMIN tạo sẵn user QA mỗi role (qa.kho@…, qa.banhang@…, qa.muahang@…).
if (existsSync('.env.local')) process.loadEnvFile('.env.local')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1, // backend giới hạn số lần đăng nhập/phút
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
  },
  projects: [{ name: 'chromium', use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        // E2E_CHANNEL=chrome → dùng Chrome cài sẵn trên máy, khỏi tải Chromium của Playwright.
        channel: process.env.E2E_CHANNEL || undefined,
      }, }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})

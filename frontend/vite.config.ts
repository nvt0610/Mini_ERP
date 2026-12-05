/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// /api được proxy sang backend NestJS (port 3000)
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  build: {
    // vendor ~860 KB (≈270 KB gzip) gồm React + Radix + TanStack + Zod…; code app tách theo route (lazy).
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Thư viện gom 1 chunk riêng: đổi code app không làm mất cache vendor.
        // KHÔNG tách vendor thành nhiều chunk (react/ui/form…) — phụ thuộc vòng giữa các chunk làm
        // thư viện chạy trước React → trắng trang "Cannot read properties of undefined (useLayoutEffect)".
        manualChunks: (id) => (id.includes('node_modules') ? 'vendor' : undefined),
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})

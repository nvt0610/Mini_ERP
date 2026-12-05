# Mini ERP — Frontend

React 19 + Vite + TypeScript, shadcn/ui + Tailwind v4, TanStack Query/Table, React Router, RHF + Zod, openapi-fetch.
Kế hoạch & checklist: [`docs/todo/frontend-todo.md`](../docs/todo/frontend-todo.md) · đặc tả trang: [`docs/MiniERP_Frontend_Pages.md`](../docs/MiniERP_Frontend_Pages.md).

## Chạy

```bash
cp .env.example .env.local   # tuỳ chọn
npm install
npm run dev                  # http://localhost:5173 (proxy /api → backend :3000)
```

Backend phải chạy ở `:3000` (xem README gốc). Dữ liệu thử: `npm run seed:demo && npm run seed:demo-docs` trong `backend/`.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run gen:api` | Sinh `src/api/schema.d.ts` từ `openapi.json` (chạy `npm run openapi:dump` ở `backend/` trước nếu backend đổi DTO) |
| `npm run lint` · `npm run typecheck` | ESLint · `tsc -b` |
| `npm test` | Vitest (quyền, Decimal, ngày, refresh token) |
| `npm run e2e` | Playwright: smoke theo role, luồng mua/bán trọn vòng qua UI, a11y form, theme. Cần backend + seed demo và `E2E_ADMIN_*` trong `.env.local` (global-setup tạo user QA mỗi role). Dùng Chrome có sẵn: `E2E_CHANNEL=chrome`; không thì `npx playwright install chromium` lần đầu |
| `npm run build` | Build production |

## Đổi giao diện

- Màu: `src/styles/themes.css` — mỗi theme chỉ là `--brand-h` / `--brand-c`; thêm theme mới thì khai báo thêm trong `src/app/theme/themes.ts`.
- Kích thước, font, mật độ: `src/styles/tokens.css`.
- Xem toàn bộ token / badge / nút: `/dev/theme` (chỉ bản dev).
- Component chỉ dùng token (`bg-primary`, `text-tone-danger-fg`, `h-control`…), không dùng màu Tailwind thô.

## Cấu trúc

```
src/
  styles/     tokens.css, themes.css, tailwind.css
  app/        router.tsx, nav.ts (menu + quyền + breadcrumb), providers.tsx, layout/, theme/
  api/        schema.d.ts (sinh), client.ts (auth + refresh), resource.ts (hook CRUD), errors.ts
  auth/       AuthProvider, permissions.ts (ma trận quyền), guards
  components/ ui/ (shadcn) · erp/ (DataTable, filters, LinkSelect, MasterCrudPage, doc/DocList, doc/DocDetail…)
  lib/        decimal.ts, date.ts, labels.ts
  modules/    master, buying, selling, payment, stock, report, admin, notification, dashboard, account
```

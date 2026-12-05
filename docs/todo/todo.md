# Mini ERP — TODO Backend

> Đọc file này đầu mỗi phiên làm việc (bức tranh tổng: `docs/MiniERP_Progress.md`). Làm xong mục nào: chuyển xuống "Đã xong" kèm commit, và cập nhật `docs/MiniERP_Overview.md` nếu là tính năng / quyết định.
> Frontend không nằm trong file này. Cập nhật lần cuối: 2026-12-05.

## Còn lại

- [ ] (Tuỳ chọn) `GET /reports/dashboard` — gộp số liệu trang chủ FE trong 1 lần gọi (skill `erp-api-for-frontend` mục 5); chưa có thì FE gọi song song
- [ ] **Frontend** — checklist chi tiết: [frontend-todo.md](frontend-todo.md) (Phase 1 MVP skeleton ✅ code xong → 2 hoàn thiện → 3 deploy); đặc tả trang: `docs/MiniERP_Frontend_Pages.md` (skill `erp-frontend-conventions`, `erp-document-ui`) — React 19 + Vite, shadcn/ui, TanStack Query, RHF + Zod, openapi-fetch
  1. Khung + đăng nhập + layout theo role · 2. Master data · 3. Chứng từ mua → bán · 4. Thu/chi, công nợ · 5. Tồn kho, sổ kho, báo cáo · 6. Dashboard, quản trị user
- [ ] **Deploy** — **cần user chọn** nơi chạy (VPS tự quản / Render / Fly.io…) + tài khoản.
  - Postgres + Redis managed (hoặc chạy chung `docker-compose.yml` trên VPS)
  - Biến môi trường production: `JWT_ACCESS_SECRET`, `DATABASE_URL`, `REDIS_URL`, `CORS_ORIGIN`, `TRUST_PROXY`, `LOG_LEVEL`, `SWAGGER_ENABLED`
  - Sau deploy: `seed:prod` (ADMIN), `db:bi-user:prod` nếu dùng Power BI; HTTPS ở reverse proxy

## Ý tưởng sau này (chưa lên kế hoạch)

- Cache Redis cho báo cáo — chỉ khi có số đo chậm (Overview mục 9, quyết định 12)
- Các mục "Không làm" ở Overview mục 4 (Credit/Debit Note, FIFO, đa tiền tệ, thuế, GL…) — chỉ làm khi đổi phạm vi dự án
- Đa công ty: thêm `company_id` (đã chừa đường, Overview mục 8)

## Đã xong

| Nhóm | Việc | Commit |
|---|---|---|
| Nghiệp vụ | Auth, Master data, Stock, Buying, Selling, Payment, BullMQ + Notification, View báo cáo + Register | `b147c1c` → `e7eca24` |
| Nên làm sớm | Graceful shutdown, `CORS_ORIGIN`, `TRUST_PROXY`, chạy thật Docker Compose, seed trong container, test BullMQ + Redis trong CI | `50bd48b` |
| Vận hành | User DB chỉ đọc cho BI, log pino + request id, `prisma.config.ts`, CI tách 3 job | `50bd48b` |
| Bảo mật | Thu hồi access token ngay (khoá user, đổi mật khẩu → `token_version`; role đọc từ DB mỗi request) | `37b4611` |
| Dữ liệu | Kiểm tra toàn vẹn (`GET /api/reports/integrity`, job 01:00 báo ADMIN), seed chứng từ demo qua service thật (`seed:demo-docs`) | `37b4611` |
| API cho FE | Filter danh sách chứng từ (ngày, nhiều status, chứng từ nguồn, `outstanding`), `GET /<doc>/:id/connections`, tên chứng từ nguồn trên dòng, tồn thấp trên `stock/balance` | `421c0bf` |
| Tài liệu | Gộp docs: Overview viết lại làm tài liệu chính, bỏ `docs/archive` | `37b4611` |

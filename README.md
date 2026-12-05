# Mini ERP — Kho & Bán hàng

[![CI](https://github.com/nvt0610/Mini_ERP/actions/workflows/ci.yml/badge.svg)](https://github.com/nvt0610/Mini_ERP/actions/workflows/ci.yml)

Quản lý kho + mua bán cho doanh nghiệp nhỏ (backend NestJS + frontend React), mô phỏng lõi **ERPNext**: vòng đời chứng từ, sổ kho, giá vốn bình quân, luồng **Procure to Pay** và **Order to Cash**, công nợ. Tên DocType / field / status giữ đúng ERPNext để sau dễ chuyển đổi.

**Stack:** NestJS 11 · TypeScript · Prisma 6 · PostgreSQL 17 · Redis + BullMQ · JWT · Jest + Supertest · Docker Compose · GitHub Actions\
**Frontend:** React 19 · Vite · shadcn/ui + Tailwind v4 · TanStack Query/Table · RHF + Zod · openapi-fetch · Vitest + Playwright — xem [frontend/README.md](frontend/README.md)

## Tính năng

| Nhóm | Có gì |
|---|---|
| Chứng từ | Draft → Submit → Cancel (`docstatus`), submit/cancel trong **1 transaction**, cancel = đảo ngược không xoá, đánh số `PO-0001`… an toàn khi đồng thời |
| Kho | Stock Ledger Entry + Bin, giá vốn **Moving Average**, lock Bin theo thứ tự cố định (không deadlock), chặn âm kho; Stock Entry nhập / xuất / chuyển kho |
| Mua hàng | PO → PR (nhập kho) → PINV (phải trả) → phiếu chi; nhận từng phần, trả hàng NCC theo giá nhập gốc, đóng/mở PO |
| Bán hàng | SO → DN (xuất kho theo giá vốn) → SINV (phải thu) → phiếu thu; khách trả hàng nhập lại theo giá vốn lúc xuất |
| Thanh toán | 1 phiếu ↔ 1 hoá đơn, trả nhiều lần (Unpaid → Partly Paid → Paid), công nợ phải thu / phải trả theo tuổi nợ 0–30 / 31–60 / >60 |
| Thông báo | BullMQ: cảnh báo tồn dưới mức tối thiểu, đánh dấu + báo hoá đơn quá hạn hằng ngày, kiểm tra toàn vẹn dữ liệu hằng đêm; API thông báo in-app |
| Bảo mật | JWT + refresh token xoay vòng (phát hiện token bị dùng lại), khoá user / đổi mật khẩu vô hiệu token **ngay**, 4 role, 1 user nhiều role, rate limit đăng nhập, helmet, kiểm tra env khi khởi động |

## Chạy nhanh bằng Docker

```bash
cp .env.example .env          # đặt JWT_ACCESS_SECRET (>= 32 ký tự)
docker compose up -d --build  # Postgres + Redis + backend, tự chạy migration
```

Swagger: <http://localhost:3000/api/docs>. Tạo ADMIN đầu tiên và dữ liệu demo ngay trong container (mật khẩu lấy từ `SEED_ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD` trong `.env`):

```bash
docker compose exec backend npm run seed:prod        # ADMIN + phương thức thanh toán
docker compose exec backend npm run seed:demo:prod   # hàng, kho, khách, NCC, user mỗi role
docker compose exec backend npm run seed:demo-docs:prod  # chứng từ mẫu: tồn đầu kỳ, PO/SO, hoá đơn, thanh toán
```

Triển khai sau nginx / load balancer: đặt `CORS_ORIGIN` (origin của FE) và `TRUST_PROXY=1` để rate limit đăng nhập lấy đúng IP client.

**Power BI / công cụ BI:** `docker compose exec backend npm run db:bi-user:prod` tạo user PostgreSQL (`BI_DB_USER` / `BI_DB_PASSWORD`) chỉ đọc được các view báo cáo `v_*`.

**Log:** JSON một dòng mỗi request (pino) kèm `req.id`; gửi header `x-request-id` để lần theo một request qua log.

## Chạy để phát triển

Cần Node 22 và PostgreSQL. Redis không bắt buộc: không có `REDIS_URL` thì job nền chạy ngay sau commit.

```bash
cd backend
cp .env.example .env     # sửa DATABASE_URL, JWT_ACCESS_SECRET, SEED_*
npm ci
npx prisma migrate deploy
npm run prisma:seed      # ADMIN đầu tiên + phương thức thanh toán
npm run seed:demo        # tuỳ chọn: hàng, kho, khách, NCC, user mỗi role
npm run seed:demo-docs   # tuỳ chọn: chứng từ mẫu (tạo qua service thật)
npm run start:dev        # http://localhost:3000/api/docs
```

Thử API: `POST /api/auth/login` → copy `access_token` → nút **Authorize** trên Swagger.

## Test

```bash
cd backend
npm test                  # unit: giá vốn, status, tuổi nợ, ngày nghiệp vụ, env
npm run test:db:prepare   # tạo DB <tên>_test và áp migration (không xoá DB dev)
npm run test:e2e          # e2e trên Postgres thật
```

E2E chạy app thật + DB thật, gồm: vòng đời từng chứng từ, nhận/giao/lên hoá đơn vượt số lượng, chặn cancel ngược chiều, trả hàng, **request song song** (2 lệnh xuất tranh tồn, 2 phiếu thu vượt nợ, 2 lệnh chuyển kho ngược chiều), bất biến *tồn = Σ sổ kho*, phân quyền từng role, và một bài **trọn vòng** PO → PR → PINV → phiếu chi / SO → DN → SINV → phiếu thu. CI chạy lint, build, unit và e2e mỗi lần push.

## Deploy miễn phí (Cloudflare Pages + Render + Neon)

| Phần | Dịch vụ (gói Free) | Ghi chú |
|---|---|---|
| Frontend | Cloudflare Pages | Static, không ngủ. SPA fallback tự bật; header cache trong `frontend/public/_headers` |
| Backend | Render Web Service (Docker) | Cấu hình `render.yaml`. Ngủ sau 15 phút không có request, lần gọi đầu sau đó chờ ~1 phút |
| PostgreSQL | Neon | 1 GB, tự tắt compute khi rảnh |
| Redis | Không dùng | Thiếu `REDIS_URL` → job chạy ngay sau commit, **không có lịch cron** (đánh dấu quá hạn: nút "Làm mới quá hạn" ở trang Công nợ, ADMIN) |

**1. Neon** — tạo project (region Singapore), copy chuỗi kết nối **Direct** (không phải pooled), thêm `?sslmode=require&connect_timeout=15`.

**2. Render** — New → Blueprint → chọn repo này (đọc `render.yaml`). Điền:
- `DATABASE_URL` = chuỗi Neon ở bước 1
- `CORS_ORIGIN` = URL Cloudflare Pages (bước 3, điền sau cũng được)

`JWT_ACCESS_SECRET` Render tự sinh. Container tự chạy `prisma migrate deploy` khi khởi động. Deploy tự động sau khi CI xanh và chỉ khi `backend/` đổi. Kiểm tra: `https://<tên>.onrender.com/api/health`.

**3. Cloudflare Pages** — Workers & Pages → Create → Pages → Connect to Git:
- Root directory: `frontend` · Build command: `npm run build` · Output: `dist`
- Biến môi trường: `VITE_API_ORIGIN=https://<tên>.onrender.com`, `NODE_VERSION=22`; bản demo công khai thêm `VITE_DEMO_MODE=true` (+ `VITE_DEMO_PASSWORD`, `VITE_DEMO_ADMIN_EMAIL` nếu muốn điền sẵn đăng nhập)

**4. Seed dữ liệu** — gói Free của Render không có shell, chạy seed từ máy mình trỏ vào Neon (mật khẩu lấy từ `SEED_*` trong `backend/.env`):

```powershell
cd backend
$env:DATABASE_URL = "<chuỗi Neon>"
npm run prisma:seed       # ADMIN + phương thức thanh toán
npm run seed:demo         # tuỳ chọn: danh mục + user mỗi role
npm run seed:demo-docs    # tuỳ chọn: chứng từ mẫu
```

**5.** Quay lại Render đặt `CORS_ORIGIN` đúng URL Pages (nhiều origin cách nhau dấu phẩy) nếu chưa đặt.

## Phân quyền

| Role | Làm được |
|---|---|
| `ADMIN` | Mọi thứ, quản lý user |
| `STOCK` | Hàng hoá, kho, Stock Entry, xem sổ kho; xem PO/PR/SO/DN |
| `SALES` | Khách hàng, SO, DN, SINV, phiếu thu, công nợ phải thu |
| `PURCHASE` | Nhà cung cấp, PO, PR, PINV, phiếu chi, công nợ phải trả |

Một user có thể có nhiều role (quyền = hợp các role). Chi tiết: [docs/MiniERP_Roles.md](docs/MiniERP_Roles.md).

## Cấu trúc

```
backend/
  prisma/            schema.prisma, migrations (CHECK, partial index viết tay), seed
  src/common/        auth guard, request context, document core (naming, lock, status),
                     jobs (BullMQ), validation, swagger helpers, ngày nghiệp vụ
  src/modules/       auth · master · stock · buying · selling · payment · notification
  test/              e2e theo module
frontend/            React SPA: modules theo nghiệp vụ, bộ chứng từ dùng chung, e2e Playwright
render.yaml          Blueprint deploy backend lên Render
docs/                tổng quan & quyết định, schema DB, phân quyền, tiến độ
.claude/skills/      quy ước dự án, nghiệp vụ chứng từ, sổ kho, bài học đã gặp
```

## Tài liệu thiết kế

- [MiniERP_Progress.md](docs/MiniERP_Progress.md) — tiến độ: đã xong gì, còn gì, mục tiêu cuối
- [MiniERP_Frontend_Pages.md](docs/MiniERP_Frontend_Pages.md) — danh sách trang frontend: route, quyền, API, tình huống
- [MiniERP_Overview.md](docs/MiniERP_Overview.md) — tài liệu chính: ý tưởng, phạm vi, nghiệp vụ từng module, vận hành, quyết định đã chốt
- [MiniERP_Schema.md](docs/MiniERP_Schema.md) — ERD, ràng buộc, ghi chú thiết kế
- [docs/todo/todo.md](docs/todo/todo.md) — việc còn lại
- [MiniERP_Roles.md](docs/MiniERP_Roles.md) — ma trận phân quyền

Một số quyết định đáng chú ý: không lùi ngày chứng từ (ngày = ngày submit theo giờ VN), trạng thái lưu dạng dẫn xuất và có CHECK khớp `docstatus`, loại/trạng thái lưu đúng chữ ERPNext (text + CHECK thay vì Prisma enum), `payment_type` / đối tác của phiếu thu chi suy từ hoá đơn thay vì nhận từ client.

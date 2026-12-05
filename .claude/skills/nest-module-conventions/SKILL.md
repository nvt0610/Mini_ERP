---
name: nest-module-conventions
description: Quy ước code backend NestJS + Prisma của Mini ERP — cấu trúc thư mục module, đặt tên Prisma model/field theo ERPNext (snake_case), DTO + ValidationPipe, @Roles() với 4 role cố định, audit created_by/updated_by qua request context, xử lý lỗi Prisma, phân trang, và cách viết unit/e2e test. Dùng khi tạo module/controller/service/DTO mới, thêm bảng vào schema.prisma, viết migration, hoặc viết test cho backend.
---

# NestJS Module Conventions (Mini ERP)

> **Việc còn lại:** đọc `docs/todo/todo.md` trước khi chọn việc; làm xong thì đánh `[x]` kèm commit.

Stack (Overview mục 2): NestJS 11, TypeScript strict, Prisma 6, PostgreSQL, Redis, BullMQ, JWT + refresh token, Jest + Supertest. Nghiệp vụ chứng từ xem `erp-document-lifecycle`, sổ kho xem `stock-ledger`.

Hiện trạng code (`backend/src`): `main.ts` đặt global prefix `api` và CORS cho `http://localhost:5173`; `PrismaModule` là `@Global()` và export `PrismaService`; `GET /api/health` ping DB. `schema.prisma` chưa có bảng nào. Giữ nguyên những thứ đó khi thêm module.

## 1. Cấu trúc thư mục

```
src/
  common/
    auth/          # JwtAuthGuard, RolesGuard, @Roles(), @CurrentUser()
    context/       # RequestContext (AsyncLocalStorage): user hiện tại cho audit
    document/      # base cho chứng từ: naming series, lockHeader, assert docstatus
    errors/        # PrismaExceptionFilter
    dto/           # PaginationQueryDto, ...
  prisma/          # đã có
  modules/
    auth/          # login, refresh, logout, users
    master/        # item, item-group, uom, warehouse, customer, supplier
    stock/         # stock-ledger.service, bin, stock-entry
    buying/        # purchase-order, purchase-receipt, purchase-invoice
    selling/       # sales-order, delivery-note, sales-invoice
    payment/       # payment-entry, mode-of-payment
    notification/  # bảng notification + BullMQ processors
    report/        # đọc PostgreSQL View
```

Mỗi DocType một thư mục con: `<doctype>.module.ts`, `.controller.ts`, `.service.ts`, `dto/`, `<doctype>.service.spec.ts`. Tên file kebab-case (`purchase-order.service.ts`). Module nghiệp vụ (`BuyingModule`…) import các module DocType con và `StockModule`.

## 2. Prisma schema

- Bảng và cột **giữ đúng tên trong `docs/MiniERP_Schema.md`** (snake_case theo ERPNext). Model PascalCase, map về tên bảng:
  ```prisma
  model PurchaseOrder {
    id          String   @id @default(uuid()) @db.Uuid
    name        String   @unique
    supplier_id String   @db.Uuid
    docstatus   Int      @default(0) @db.SmallInt
    grand_total Decimal  @default(0) @db.Decimal(18, 2)
    per_received Decimal @default(0) @db.Decimal(5, 2)
    created_at  DateTime @default(now()) @db.Timestamptz(6)
    updated_at  DateTime @updatedAt @db.Timestamptz(6)
    created_by  String?  @db.Uuid
    updated_by  String?  @db.Uuid
    items       PurchaseOrderItem[]
    @@map("purchase_order")
  }
  ```
- Field giữ snake_case (không camelCase + `@map`) để code, API, docs và ERPNext dùng cùng một tên.
- Tiền: `Decimal(18,2)`; qty: `Decimal(18,3)`; rate/valuation: `Decimal(18,6)`. Không dùng `Float`.
- Thời gian `Timestamptz`, luôn lưu UTC.
- Loại/trạng thái chứng từ (giá trị có dấu cách như "Material Receipt", "Partly Paid"): cột `String` + CHECK viết tay trong migration, hằng số + kiểu TS ở `src/common/erp-enums.ts`; validate `@IsIn(values(X))`, Swagger `enum: values(X)`. **Không** dùng Prisma enum cho chúng (Prisma bắt API trả mã `MATERIAL_RECEIPT`). Prisma enum chỉ cho giá trị không dấu cách (`Role`, `NotificationKind`).
- Giá trị đọc từ DB là `string` → ép `as StockEntryType`… (DB đã CHECK).
- Index ghi trong Schema mục "Ghi chú thiết kế" phải có trong `@@index`. FK chuẩn → `@relation`; cột polymorphic (`voucher_*`, `ref_*`, `party_*`, `reference_*`) **không** có FK, validate ở service.
- Bảng dòng: `parent_id` + `idx`, `onDelete: Cascade` chỉ có tác dụng khi xoá Draft.
- Schema thật: `backend/prisma/schema.prisma` (29 bảng; migrations `init_schema`, `returns_and_status`). CHECK, partial index được thêm tay trong SQL migration — Prisma không quản lý chúng nên migration mới không xoá, nhưng cũng không tự tạo lại: khi đổi cột liên quan phải tự sửa SQL. Sửa schema → sửa cả `docs/MiniERP_Schema.md`.
- Self-relation return: scalar giữ tên ERPNext `return_against`, relation field tên `return_against_doc`.
- `updated_at` là `@updatedAt` (không default ở DB) → mọi SQL raw INSERT/UPDATE tự set `updated_at = now()`.
- Migration: `npm run prisma:migrate -- --name <mô_tả>` (dev). View báo cáo và constraint Prisma không biểu diễn được (CHECK, partial index) → sửa tay file SQL của migration, không chạy SQL ngoài migration.

## 3. Controller & DTO

- Route: số nhiều kebab-case theo DocType: `/api/purchase-orders`, `/api/purchase-orders/:id/submit`, `/api/purchase-orders/:id/cancel`, `/api/purchase-receipts/from-purchase-order/:poId`.
- Bật global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` trong `main.ts`. DTO dùng `class-validator` + `class-transformer` (cần `npm i class-validator class-transformer` lần đầu).
- DTO tạo/sửa **không** nhận các field hệ thống: `name`, `docstatus`, `status`, `per_*`, `outstanding_amount`, `*_qty` trên dòng, `amount`, `grand_total`, audit. Server tự tính `amount = qty × rate`, `grand_total = Σ amount`.
- Số thập phân nhận vào dạng string hoặc number, đổi sang `Prisma.Decimal` ở service; trả ra dạng string (Prisma Decimal serialize thành string — giữ nguyên, frontend tự format).
- Controller mỏng: chỉ map HTTP ↔ service. Không gọi `prisma` trong controller.
- Danh sách: `?page=1&page_size=20` (tối đa 100), sắp mặc định `created_at desc`, trả `{ data, total, page, page_size }`. Bộ lọc dùng tên field ERPNext (`?docstatus=1&supplier_id=...`).

## 3b. Swagger (bắt buộc cho mọi endpoint mới)

- Đã cấu hình: `src/swagger.ts` (UI `/api/docs`, JSON `/api/docs-json`, bearer scheme tên `access-token`), CLI plugin `@nestjs/swagger` trong `nest-cli.json` (đọc `class-validator` + JSDoc của class trong file `*.dto.ts` / `*.view.ts`).
- Controller: `@ApiTags('<Nhóm>')`; route cần đăng nhập thêm `@ApiBearerAuth('access-token')`; mỗi route có `@ApiOperation({ summary })` tiếng Việt và response chính (`@ApiOkResponse({ type })`, `@ApiCreatedResponse`, `@ApiNoContentResponse`) + lỗi nghiệp vụ hay gặp (`@ApiConflictResponse({ type: ErrorResponse })`, 404...).
- Response phải là **class** (interface không có metadata) đặt trong `*.dto.ts` / `*.view.ts`; mô tả + ví dụ bằng JSDoc `/** mô tả 
 @example ... */` ngay trên field.
- Enum khai báo tay: `Role` → `@ApiProperty({ enum: Role, enumName: 'Role' })`; hằng số ERPNext → `@ApiProperty({ enum: values(X), enumName: 'X' })` — plugin không tự suy được.
- Query DTO có default → `@ApiPropertyOptional` (nếu không Swagger báo là bắt buộc).
- Plugin chỉ chạy qua `nest build` / `nest start`; Jest không cần.
- Helper sẵn có (`src/common/swagger/crud-docs.ts`): `@ApiCrudController(tag)`, `@ApiList(View, label)`, `@ApiGetOne`, `@ApiCreate`, `@ApiUpdate`, `@ApiRemove`, `rolesLabel()`; `PageOf(View)` (`src/common/dto/response.dto.ts`) sinh schema trang `{ data, total, page, page_size }`; `ErrorResponse`, `AuditView` dùng chung.
- Master data mẫu (`src/modules/master`): bảng cùng cấu trúc dùng controller sinh từ factory (`named-master.ts`, `party.controllers.ts`) — thêm bảng tương tự thì thêm 1 cấu hình, không chép CRUD. List query dùng `ListQueryDto` (`page`, `page_size`, `q`, `disabled`) + `pageArgs()`, `contains()`; lỗi ghi qua `throwWriteError()`; số thập phân qua `@IsMoney()` / `@IsQty()`.

## 4. Auth & phân quyền

- JWT access token ngắn hạn + refresh token lưu **hash** trong `refresh_token`, revoke bằng `revoked_at` (Overview 5.1). Chi tiết bảo mật token xem skill `auth-implementation-patterns`.
- Đã có (`src/common/auth`, `src/modules/auth`): `JwtAuthGuard` + `RolesGuard` global (đăng ký `APP_GUARD` trong `AuthModule`); route public đánh `@Public()` (login, refresh, logout, health). Module mới chỉ cần `@Roles(...)`, không tự viết guard.
- Audit: `RequestContext.userId` (AsyncLocalStorage, `src/common/context`) — dùng cho `created_by/updated_by`.
- Cấu hình app (prefix `api`, `ValidationPipe`, `PrismaExceptionFilter`) nằm ở `src/setup-app.ts`.
- Package `@nestjs/*` phải cùng major với Nest đang dùng (11): `@nestjs/config@4`, `@nestjs/jwt@11`. Bản 12 là ESM-only, Jest không nạp được.
- `@Roles('PURCHASE')` + `RolesGuard`; ADMIN luôn qua. Không làm Role Permission theo DocType. Role nào được gì: tra `docs/MiniERP_Roles.md` — không tự suy.
- 1 user nhiều role: bảng `user_role (user_id, role)`, access token mang `roles[]`, `@CurrentUser()` trả `{ id, roles }`. `@Roles(a, b)` = có ít nhất 1 role khớp.

## 5. Audit & request context

- Mọi bảng có `created_by/updated_by/created_at/updated_at` (thay cho audit_log).
- Middleware ghi user hiện tại vào `RequestContext` (AsyncLocalStorage); service lấy `created_by/updated_by` từ đó — không truyền `user` qua mọi tầng. Job BullMQ chạy với user hệ thống (null).
- Truy vấn đi qua service/repository, không rải `prisma.xxx.findMany` khắp nơi — để sau thêm `company_id` (SaaS) chỉ sửa một chỗ (Overview mục 8).

## 6. Lỗi

`PrismaExceptionFilter` global:

| Nguồn | HTTP |
|---|---|
| Prisma `P2002` (unique) | 409 |
| Prisma `P2025` (not found) | 404 |
| Prisma `P2003` (FK) | 409 — "đang được tham chiếu" |
| Sai docstatus, còn chứng từ sau, master đã có giao dịch | 409 `ConflictException` |
| Tồn âm, vượt số còn lại, `paid_amount > outstanding_amount` | 400 `BadRequestException` |

Thông báo lỗi nghiệp vụ bằng tiếng Việt, nêu cụ thể chứng từ/item/kho liên quan. Không trả stack trace hay câu SQL ra client.

## 7. Background job

- BullMQ queue khai báo trong module sở hữu (`notification`). Job nhận id, không nhận cả object.
- Chỉ enqueue **sau** khi transaction commit (Overview 5.8). Mỗi job có `attempts` + `backoff`, processor idempotent. Chi tiết xem skill `bullmq-specialist`.

## 8. Test

- Unit: `src/**/*.spec.ts` cạnh file (Jest `rootDir: src`). Tách logic tính toán (giá vốn, status, per_*, tổng tiền) thành hàm thuần để test không cần DB. Mock `PrismaService` chỉ cho service đơn giản.
- E2E: `test/*.e2e-spec.ts` (`npm run test:e2e`, chạy tuần tự), Supertest gọi app thật + Postgres thật.
  - DB test: `mini_erp_test` (tên DB dev + `_test`, hoặc `TEST_DATABASE_URL`). `test/setup-env.ts` tự trỏ `DATABASE_URL` sang đó — không bao giờ chạm DB dev.
  - Tạo/cập nhật DB test: `npm run test:db:prepare` (`prisma migrate deploy`, không xoá dữ liệu).
  - Dựng app bằng `createTestApp()` trong `test/utils/test-app.ts` (dùng chung `setupApp()` với `main.ts`); dọn dữ liệu bằng `truncateAll(prisma)` trong `beforeEach`; tạo user bằng `createUser()`.
  - Không dùng `prisma migrate reset` (Prisma chặn khi AI chạy, và xoá sạch DB).
- Mọi thứ liên quan transaction, lock, đồng thời → bắt buộc e2e trên DB thật.
- Trước khi báo xong: `npm run lint`, `npm run build`, `npm test`, và `npm run test:e2e` nếu có đụng tới DB.

## 9. Không làm (đã cắt khỏi scope)

Workflow duyệt, Amend, Role Profile, email/WebSocket, đa tiền tệ, thuế, GL, serial/batch, FIFO, UOM conversion, Price List — xem danh sách "Bỏ" ở Overview mục 4. Gặp yêu cầu chạm các phần này thì hỏi lại trước khi code.

## 10. Bài học đã gặp (đọc trước khi code module mới)

Lỗi thật đã mắc trong dự án — kiểm tra lại từng điểm khi viết code/test:

| # | Bẫy | Cách đúng |
|---|---|---|
| 1 | `Decimal(0).isPositive()` = **true** (decimal.js coi 0 là dương) → `qty = 0` lọt validate | Luôn so sánh `gt(0)` / `lt(0)` / `isZero()`, không dùng `isPositive/isNegative` |
| 2 | Prisma enum không có dấu cách → API trả `MATERIAL_RECEIPT` thay vì chữ ERPNext | Giá trị có dấu cách: cột text + CHECK + hằng số `erp-enums.ts` (mục 2) |
| 3 | `@nestjs/config@12`, `@nestjs/jwt@12` là ESM cho Nest 12 → Jest không nạp được | Package `@nestjs/*` cùng major với `@nestjs/core` (đang là 11) |
| 4 | File ngoài `src/` (vd. `prisma/seed.ts`) lọt vào build → output thành `dist/src/...`, `start:prod` hỏng | `tsconfig.build.json` exclude `prisma`, `test` |
| 5 | Ngày nghiệp vụ tính theo UTC → chứng từ 0h–7h giờ VN mang ngày hôm trước | `businessToday()`, `businessDayStart()` (`src/common/time.ts`); test dùng `businessDateString()` |
| 6 | `@updatedAt` không có default ở DB → SQL raw INSERT lỗi NOT NULL | SQL raw luôn set `updated_at = now()` |
| 7 | Partial unique `stock_ledger_entry(... ) WHERE is_cancelled = false` → ghi SLE đảo ngược trước khi đánh dấu gốc sẽ vi phạm | Cancel: đánh `is_cancelled` bản gốc trước, SLE đảo ngược insert với `is_cancelled = true` |
| 8 | Hai module có DTO cùng tên class (`ReturnItemDto`) → Swagger ghi đè schema | Tên class DTO/View là duy nhất toàn app (thêm tiền tố module: `SalesReturnItemDto`) |
| 9 | Query DTO có giá trị default → Swagger báo **required** | `@ApiPropertyOptional` cho mọi field query tuỳ chọn |
| 10 | JSDoc `/** */` trên method controller ghi đè `summary` của `@ApiOperation` (plugin introspectComments) | Comment trên method dùng `//`, mô tả đưa vào decorator |
| 11 | `prisma migrate reset` bị Prisma chặn khi AI chạy, và xoá sạch DB | DB test: `npm run test:db:prepare` (migrate deploy) + `truncateAll()` trong test |
| 12 | Test so thứ tự chuỗi có dấu ("Hà" vs "HCM") phụ thuộc collation Postgres | Dữ liệu test có thứ tự không mơ hồ (tiền tố số) |
| 13 | Test đếm sai kỳ vọng (số SLE, số dòng) dù code đúng | Ghi chú phép tính ngay cạnh `expect` (vd. `// 2 nhập + 1 xuất = 3`) |
| 14 | Ghi file lớn bằng heredoc bash dễ vỡ (ký tự `'`, `${}`) | Dùng tool Write cho file mới; sửa nhỏ dùng Edit / script Python có `assert count == 1` |
| 16 | BullMQ 6 coi `ioredis` là optional peer → không cài kèm; app chỉ lỗi khi có `REDIS_URL` thật (test inline không phát hiện) | Khai báo `ioredis` trong dependencies; nhánh Redis có test riêng `jobs-redis.e2e-spec.ts` chạy trong CI |
| 17 | Thêm migration cho View: Prisma không quản lý view | `CREATE VIEW` viết tay trong migration; sửa view = migration mới `CREATE OR REPLACE VIEW`; chọn cột cụ thể và ép `count(*)::int` (BigInt không serialize JSON) |
| 18 | Dockerfile `CMD ["sh","-c","... && node ..."]` → `sh` là PID 1, không chuyển SIGTERM → `docker stop` kill app (mã 137) | `exec node ...` trong `sh -c` + `app.enableShutdownHooks()`; kiểm bằng `docker compose stop` → mã 0 |
| 19 | Có `prisma.config.ts` thì Prisma CLI **không tự đọc `.env`**; file `.ts` ở gốc `backend/` lọt vào `nest build` | `import 'dotenv/config'` trong config; `tsconfig.build.json` exclude `prisma.config.ts`; Dockerfile copy file config vào image |
| 15 | Docs lệch code sau khi đổi schema/quyết định | Mỗi module xong: cập nhật `MiniERP_Overview.md` (*Đã làm*), `MiniERP_Schema.md`, skill liên quan trong cùng commit |

Quy trình mỗi module (đã chạy ổn cho Stock, Buying, Selling):
1. Đọc docs + skill nghiệp vụ → viết hàm thuần (tính toán/status) kèm unit test trước.
2. Service: transaction, `lockDoc`/`lockDocs` theo thứ tự chứng từ → nguồn → Bin; gom lỗi validate rồi trả 400 một lần.
3. Controller + Swagger (`crud-docs.ts`, `doc-docs.ts`), view class cho response.
4. E2E trên DB test: vòng đời, vượt số lượng, chặn cancel ngược chiều, đồng thời (`Promise.all`), bất biến, phân quyền từng role.
5. Lint + build + toàn bộ test → cập nhật docs → commit.

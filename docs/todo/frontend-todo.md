# Mini ERP — TODO Frontend

> Đọc cùng: [../MiniERP_Frontend_Pages.md](../MiniERP_Frontend_Pages.md) (đặc tả 27 trang P01–P27) · skill `erp-frontend-conventions`, `erp-document-ui`, `shadcn`, `frontend-architecture`, `frontend-data-contracts`, `tanstack-query-expert`, `zod-validation-expert`, `react-ui-patterns`, `vitest-skill`, `playwright-skill`.
> Làm xong mục nào: đánh `[x]` + commit. Cập nhật lần cuối: 2026-12-05.
> **Hiện trạng (2026-12-06):** Phase 1 (`31adacb`), Phase 2 (`d384308`) và Phase 3 phần code xong: Playwright 7 test pass (smoke 3 role, luồng mua/bán trọn vòng qua UI, a11y, theme), code-split, a11y form, cấu hình deploy free (Cloudflare Pages + Render + Neon). Còn: user tạo tài khoản và deploy theo README.
> Endpoint/DTO dưới đây lấy từ OpenAPI thật của backend (`/api/docs-json`, 130 endpoint) — tên DTO = tên schema mà `openapi-typescript` sinh ra.

## 0. Ba phase

| Phase | Mục tiêu | Xong khi |
|---|---|---|
| **1 — MVP skeleton** (✅ code xong 2026-12-05, còn chạy Playwright) | Toàn bộ khung chạy được: theme + layout + auth + router 27 trang + bộ component dùng chung + **mỗi trang là skeleton gọi API thật** (danh sách đọc được, chi tiết đọc được) | Đăng nhập 4 tài khoản demo, đi hết menu, mọi trang hiện dữ liệu thật hoặc trạng thái rỗng, không lỗi console; CI `frontend` xanh; Playwright smoke qua |
| 2 — Hoàn thiện trang | Form tạo/sửa, nút Submit/Cancel/Close/Tạo tiếp/Trả hàng, dialog, khối Liên kết, công nợ, báo cáo, dashboard đủ khối | Chạy được 14 luồng ở Pages mục 4 bằng tay |
| 3 — Chất lượng & deploy | E2E Playwright từng luồng, kiểm ma trận quyền, a11y, tối ưu bundle, deploy + `CORS_ORIGIN` | Link demo công khai trong README |

**Định nghĩa "skeleton" của Phase 1** (mỗi trang):
- Route + guard quyền + mục menu + breadcrumb + `PageHeader` (tiêu đề, nút chính — nút chỉ hiện, Phase 2 mới gắn hành động nếu là form).
- Danh sách: `DataTable` gọi endpoint `GET` thật, phân trang server, ô tìm `q` + 1–2 filter chính trên URL, loading / rỗng / lỗi.
- Chi tiết: gọi `GET /:id`, hiện header + bảng dòng chỉ đọc + `StatusBadge`. Chưa cần form sửa.
- Danh mục (P19–P25) và đăng nhập/tài khoản là ngoại lệ: làm **đầy đủ** ngay Phase 1 vì dùng chung `MasterCrudPage` và cần để test.

---

## 1. Hệ thống theme (một bộ, đổi màu một chỗ)

Mục tiêu: mọi màu / bo góc / khoảng cách / font / độ đặc của bảng đều là **CSS variable**; component chỉ dùng token, không dùng màu Tailwind thô (`bg-blue-500`). Đổi theme = sửa 1 file hoặc thêm 1 khối `[data-theme]`.

### 1.1 File

```
frontend/src/styles/
  tokens.css      # token gốc: palette, radius, font, spacing, density, layout size
  themes.css      # các theme: [data-theme="indigo"], [data-theme="emerald"], … × light/.dark
  tailwind.css    # @import "tailwindcss"; @theme inline { map var → utility }; @layer base
  print.css       # in hoá đơn bằng trình duyệt (Phase 2)
```

### 1.2 Tầng token

| Tầng | Ví dụ biến | Ai sửa |
|---|---|---|
| **Brand** (đổi màu thương hiệu) | `--brand-h`, `--brand-c` (OKLCH hue/chroma) → sinh `--primary`, `--primary-foreground`, `--ring`, `--sidebar-primary` | đổi theme |
| **Semantic shadcn** | `--background`, `--foreground`, `--card`, `--popover`, `--muted`, `--accent`, `--border`, `--input`, `--destructive`, `--sidebar*`, `--chart-1..5` | theme (light + dark) |
| **Tone nghiệp vụ** (status) | `--tone-neutral`, `--tone-info`, `--tone-warning`, `--tone-success`, `--tone-danger`, `--tone-purple` — mỗi tone có `-bg`, `-fg`, `-border` | theme |
| **Hình khối** | `--radius`, `--font-sans`, `--font-mono`, `--shadow-card` | theme |
| **Mật độ** | `--row-h` (bảng), `--control-h` (input/button), `--gap` — `[data-density="compact"|"comfortable"]` | user chọn |
| **Layout** | `--sidebar-w` (16rem), `--sidebar-w-collapsed` (3.5rem), `--header-h` (3.5rem), `--content-max` (1440px), `--page-px` | ít khi đổi |

- `tailwind.css` map qua `@theme inline` (Tailwind v4): `--color-primary: var(--primary)`, `--color-tone-warning: var(--tone-warning)`… → dùng `bg-primary`, `text-tone-danger-fg`, `h-(--control-h)`.
- Theme mặc định `indigo` + 2 theme mẫu (`emerald`, `slate`) để chứng minh đổi được. Thêm theme mới = copy một khối trong `themes.css`, đổi `--brand-h/--brand-c` (+ tinh chỉnh nếu cần).
- Dark mode: class `.dark` trên `<html>`; theme × mode độc lập.

### 1.3 ThemeProvider

- `app/theme/ThemeProvider.tsx`: state `{ theme, mode: 'light'|'dark'|'system', density }`, lưu `localStorage['erp.ui']`, set `data-theme`, `data-density`, class `dark` trên `<html>`; nghe `prefers-color-scheme` khi `system`.
- Script nhỏ inline trong `index.html` đặt thuộc tính **trước** khi React chạy (tránh nháy màu).
- `ThemeMenu` trong header: chọn theme (ô màu), sáng/tối/hệ thống, mật độ.
- `lib/labels.ts`: `STATUS_META[status] = { label: 'Chưa thanh toán', tone: 'warning' }` — `StatusBadge` chỉ đọc tone → class token. Một bảng duy nhất (theo `erp-document-ui` mục 2).

### 1.4 Typography & icon

- Font: `Inter` (có tiếng Việt) qua `@fontsource-variable/inter`, số trong bảng dùng `font-variant-numeric: tabular-nums` (class `num`), tiền/qty căn phải.
- Icon: `lucide-react`, mỗi mục menu có icon (khai báo trong `app/nav.ts`).

---

## 2. Layout

```
┌──────────── header (--header-h) ─────────────────────────────┐
│ ☰  Logo Mini ERP │ breadcrumb …            🔍  🔔(3)  🎨  👤 │
├─sidebar──────────┬───────────────────────────────────────────┤
│ Trang chủ        │ PageHeader: Tiêu đề        [Lọc] [+ Tạo]  │
│ Mua hàng ▾       │ ┌ Toolbar filter (URL) ────────────────┐  │
│   Đơn mua        │ │ DataTable / DocView / Form            │  │
│   …              │ └───────────────────────────────────────┘  │
│ (theo role)      │                                             │
│ ◀ thu gọn        │                                             │
└──────────────────┴───────────────────────────────────────────┘
```

| Thành phần | File | Việc |
|---|---|---|
| `AppShell` | `app/layout/AppShell.tsx` | grid sidebar + header + `<Outlet>`; sidebar thu gọn (lưu localStorage), mobile = `Sheet` |
| `SidebarNav` | `app/layout/SidebarNav.tsx` | đọc `app/nav.ts` (nhóm → mục: label, icon, path, `perm`), lọc bằng `can()`, ẩn nhóm rỗng, highlight route hiện tại |
| `Header` | `app/layout/Header.tsx` | nút thu sidebar, `Breadcrumbs`, `CommandMenu` (Ctrl+K nhảy trang — tuỳ chọn Phase 2), `NotificationBell`, `ThemeMenu`, `UserMenu` |
| `PageHeader` | `components/erp/PageHeader.tsx` | tiêu đề, mô tả, slot `actions` |
| `Breadcrumbs` | `app/layout/Breadcrumbs.tsx` | lấy `handle.crumb` của route (React Router `useMatches`) |
| `AuthLayout` | `app/layout/AuthLayout.tsx` | trang login căn giữa, nền theo theme |
| `ErrorBoundary` | `app/layout/RouteError.tsx` | `errorElement` mỗi route: 404 / 403 / lỗi chung + thử lại |

`app/nav.ts` là **nguồn duy nhất** cho menu + breadcrumb + quyền route (router đọc lại `perm` từ đây) → thêm trang = thêm 1 dòng.

---

## 3. Hợp đồng dữ liệu (DTO phía FE)

### 3.1 Sinh type

- [x] Backend: script `npm run openapi:dump` (trong `backend/`) dựng app không listen, ghi `frontend/openapi.json` — FE sinh type **không cần chạy server**; CI so khác biệt (`git diff --exit-code frontend/openapi.json`) để bắt backend đổi DTO mà FE chưa sinh lại.
- [x] FE: `npm run gen:api` = `openapi-typescript openapi.json -o src/api/schema.d.ts`.
- [x] `src/api/types.ts` — alias ngắn, **chỉ alias, không định nghĩa tay**:

```ts
import type { components, paths } from './schema';
export type S = components['schemas'];
export type Role = S['UserView']['roles'][number];
export type Page<T> = { data: T[]; total: number; page: number; page_size: number };
export type ListQuery<P extends keyof paths> =
  NonNullable<paths[P]['get'] extends { parameters: { query?: infer Q } } ? Q : never>;
// vd. ListQuery<'/api/purchase-orders'> = { page?, page_size?, q?, docstatus?, status?, from_date?, … }
```

### 3.2 Bảng DTO theo nhóm

Request = body gửi lên (Zod schema của form mô phỏng đúng DTO này). Response = View trả về. `Page<X>` = `{data,total,page,page_size}`.

| Nhóm | Request DTO | Response View | Ghi chú FE |
|---|---|---|---|
| Auth | `LoginDto {email,password}` · `RefreshTokenDto {refresh_token}` · `ChangePasswordDto {current_password,new_password}` | `LoginResult {user,access_token,access_token_expires_in,refresh_token,refresh_token_expires_at}` · `TokenPair` · `UserView {id,email,full_name,roles[],enabled}` | |
| User | `CreateUserDto {email,full_name,password,roles[]}` · `UpdateUserDto {full_name?,roles?,enabled?}` · `SetPasswordDto {password}` | `UserView`, `UsersPage` | |
| Danh mục tên | `CreateNamedDto {name}` · `UpdateNamedDto {name?,disabled?}` | `ItemGroupView`, `UomView`, `WarehouseView`, `ModeOfPaymentView` | 4 trang dùng chung 1 config |
| Item | `CreateItemDto {item_code,item_name,item_group_id,uom_id,is_stock_item?,min_qty?,standard_buying_rate?,standard_selling_rate?}` · `UpdateItemDto` (không có `item_code`, thêm `disabled`) | `ItemView` | số là chuỗi |
| Đối tác | `CreateCustomerDto {customer_name,phone?,email?}` · `CreateSupplierDto {supplier_name,…}` · `Update*Dto` | `CustomerView`, `SupplierView` | |
| Stock Entry | `StockEntryDto {stock_entry_type, items: StockEntryItemDto {item_id,s_warehouse_id?,t_warehouse_id?,qty,basic_rate?}[]}` | `StockEntryView` | |
| PO | `PurchaseOrderDto {supplier_id,schedule_date?,items: {item_id,warehouse_id,qty,rate?}[]}` | `PurchaseOrderView` | |
| PR | `PurchaseReceiptDto {supplier_id,items: {item_id,warehouse_id,qty,rate?,purchase_order_item_id?}[]}` · `MakeReturnDto {items?: ReturnItemDto {return_against_item_id,qty}[]}` | `PurchaseReceiptView` | |
| PINV | `PurchaseInvoiceDto {supplier_id,due_date?,items: {item_id,qty,rate?,purchase_receipt_item_id?}[]}` | `PurchaseInvoiceView` | |
| SO / DN / SINV | `SalesOrderDto {customer_id,delivery_date?,items}` · `DeliveryNoteDto` · `MakeSalesReturnDto` · `SalesInvoiceDto {customer_id,due_date?,items}` | `SalesOrderView`, `DeliveryNoteView`, `SalesInvoiceView` | đối xứng bên mua |
| Payment | `PaymentEntryDto {reference_doctype,reference_id,mode_of_payment_id,paid_amount?,reference_no?}` | `PaymentEntryView` | không gửi `payment_type`/đối tác |
| Liên kết | — | `ConnectionsView {sources,targets,returns,payments: DocLinkView[]}` | |
| Kho | — | `BinView {item,warehouse,actual_qty,valuation_rate,stock_value,min_qty,below_min_qty}` · `StockLedgerView` | |
| Công nợ | — | `AgingReportView {as_of,rows: AgingRowView[],total}` · `OverdueRefreshView` | không phân trang |
| Báo cáo | — | `RegisterPageView {data,total,page,page_size,totals}` · `IntegrityReportView {ok,checked_at,checks,issues}` | |
| Thông báo | — | `NotificationPageView {…, unread_count}` · `MarkAllReadView` | |

### 3.3 Endpoint wrapper

- [x] `api/client.ts`: `createClient<paths>({ baseUrl: import.meta.env.VITE_API_ORIGIN ?? '' })` (Vite đã proxy `/api` → `:3000`) + middleware: gắn Bearer, 401 → refresh **dùng chung 1 promise** → thử lại 1 lần, lỗi → `ApiError`.
- [x] `api/errors.ts`: `ApiError { status, messages: string[] }` (chuẩn hoá `message: string | string[]`).
- [x] `api/resource.ts` — factory hook cho mọi resource, để không chép tay 20 lần:

```ts
const po = resource('/api/purchase-orders', { key: 'purchase-orders' });
po.useList(params)        // GET    /purchase-orders?…        → Page<PurchaseOrderView>
po.useOne(id)             // GET    /purchase-orders/{id}
po.useCreate()            // POST   body PurchaseOrderDto
po.useUpdate(id)          // PUT|PATCH theo resource (master = PATCH, chứng từ = PUT)
po.useRemove()            // DELETE
po.useAction('submit')    // POST   /{id}/submit|cancel|close|reopen
po.useConnections(id)     // GET    /{id}/connections
```
Query key: `[key,'list',params]`, `[key,'detail',id]`, `[key,'connections',id]`. Map invalidate liên quan trong `api/invalidation.ts` (submit PR → `purchase-orders`, `stock-balance`, `stock-ledger`…).

---

## 4. Phase 1 — MVP skeleton (checklist)

### 1A. Nền dự án
- [x] Cài: `tailwindcss @tailwindcss/vite`, shadcn init (style `new-york`, base `neutral`, CSS variables), `react-router`, `@tanstack/react-query` (+ devtools), `@tanstack/react-table`, `react-hook-form @hookform/resolvers zod`, `openapi-fetch`, `openapi-typescript` (dev), `decimal.js`, `date-fns date-fns-tz`, `lucide-react`, `sonner`, `@fontsource-variable/inter`, `vitest @testing-library/react jsdom`, `@playwright/test`.
- [x] Alias `@/` → `src/` (vite + tsconfig). Xoá `App.css`, logo Vite.
- [x] shadcn component: button, input, label, select, checkbox, switch, dialog, alert-dialog, sheet, dropdown-menu, popover, command, table, tabs, badge, card, skeleton, tooltip, separator, breadcrumb, sidebar, scroll-area, pagination, sonner, form, textarea, calendar.
- [x] `.env.example`: `VITE_API_ORIGIN=` (trống = cùng origin qua Vite proxy), `VITE_DEMO_MODE`, `VITE_DEMO_PASSWORD`, `VITE_DEMO_ADMIN_EMAIL`.
- [x] Script: `dev`, `build`, `lint`, `typecheck` (`tsc -b`), `test` (vitest), `e2e` (playwright), `gen:api`.

### 1B. Theme + layout (mục 1, 2)
- [x] `styles/tokens.css`, `themes.css` (indigo/emerald/slate × light/dark), `tailwind.css`.
- [x] `ThemeProvider`, `ThemeMenu`, script chống nháy trong `index.html`.
- [x] `AppShell`, `SidebarNav`, `Header`, `Breadcrumbs`, `PageHeader`, `AuthLayout`, `RouteError`.
- [x] `app/nav.ts` đủ 27 mục theo Pages mục 1 (nhóm, icon, path, perm).
- [x] Trang `/dev/theme` (chỉ dev): bảng màu token, mọi tone `StatusBadge`, button/input mọi kích cỡ, bảng mẫu — để soát theme mới.

### 1C. API + auth
- [x] Backend `openapi:dump` + FE `gen:api`, `api/types.ts`, `client.ts`, `errors.ts`, `resource.ts`, `invalidation.ts`.
- [x] `auth/AuthProvider` (access token trong bộ nhớ, refresh token `localStorage`, khôi phục phiên khi F5 bằng `POST /auth/refresh` → `GET /auth/me`), `useAuth`, `RequireAuth`, `RequireRole`.
- [x] `auth/permissions.ts`: `can(user, resource, 'read'|'write')` chép ma trận Roles.md; phiếu thu/chi tách `payment-receive` / `payment-pay`.
- [x] P01 Đăng nhập **đầy đủ** (`POST /auth/login`, 401/429, `next`, bảng tài khoản demo khi `VITE_DEMO_MODE`).
- [x] P04 Tài khoản **đầy đủ** (`GET /auth/me`, `POST /auth/change-password` → đăng xuất).
- [x] `UserMenu` → `POST /auth/logout`.

### 1D. Thành phần dùng chung
- [x] `lib/decimal.ts` (cộng/nhân chuỗi, format `vi-VN`), `lib/date.ts` (UTC → `Asia/Ho_Chi_Minh`, `dd/MM/yyyy`, `YYYY-MM-DD` cho filter), `lib/labels.ts` (status, stock_entry_type, payment_type, kind, role → nhãn + tone).
- [x] `Money`, `Qty`, `DateText`, `StatusBadge`, `DocstatusBadge`, `ProgressCell` (`per_*`).
- [x] `DataTable` (TanStack Table, server pagination, `useUrlFilters` đọc/ghi search params, skeleton theo `--row-h`, rỗng, lỗi + thử lại, chọn `page_size` 20/50/100).
- [x] `FilterBar` (ô `q` debounce 300ms, `Select` status nhiều giá trị, khoảng ngày, `LinkSelect`).
- [x] `LinkSelect` (Combobox: `GET /<master>?q=&disabled=false&page_size=20`, hiện tên bản ghi đã chọn kể cả khi đã tắt).
- [x] `ConfirmDialog`, `ErrorAlert` (400 mảng, 409), toast lỗi toàn cục cho 403/429/mạng.
- [x] `EmptyState`, `PageSkeleton`, `NotFound`, `Forbidden`.

### 1E. Trang (skeleton theo định nghĩa mục 0)

| # | Trang | Phase 1 làm | Endpoint dùng ở Phase 1 |
|---|---|---|---|
| P01 | Đăng nhập | **đầy đủ** | `POST /auth/login`, `GET /auth/me` |
| P02 | Dashboard | lời chào + 4 thẻ số (Draft của tôi, tồn thấp, phải thu, phải trả theo quyền) | `GET /stock/balance?below_min=true&page_size=5`, `GET /accounts/receivable`, `GET /accounts/payable`, list `?docstatus=0&page_size=1` |
| P03 | Thông báo | danh sách + đánh dấu đọc; chuông header có badge (poll 60s) | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all` |
| P04 | Tài khoản | **đầy đủ** | `GET /auth/me`, `POST /auth/change-password` |
| P05 | PO | list + detail đọc | `GET /purchase-orders` (`q,supplier_id,status,docstatus,from_date,to_date`), `GET /purchase-orders/{id}` |
| P06 | PR | list 2 tab (`is_return`) + detail đọc | `GET /purchase-receipts`, `GET /purchase-receipts/{id}` |
| P07 | PINV | list (cột còn nợ) + detail đọc | `GET /purchase-invoices` (`outstanding`), `GET /purchase-invoices/{id}` |
| P08 | SO | list + detail đọc | `GET /sales-orders`, `GET /sales-orders/{id}` |
| P09 | DN | list 2 tab + detail đọc | `GET /delivery-notes`, `GET /delivery-notes/{id}` |
| P10 | SINV | list + detail đọc | `GET /sales-invoices`, `GET /sales-invoices/{id}` |
| P11 | Phiếu thu/chi | list tab Thu/Chi theo quyền + detail đọc | `GET /payment-entries` (`payment_type`), `GET /payment-entries/{id}` |
| P12 | Phải thu | bảng tuổi nợ | `GET /accounts/receivable` |
| P13 | Phải trả | bảng tuổi nợ | `GET /accounts/payable` |
| P14 | Tồn kho | bảng + lọc `below_min`, `bin_id` | `GET /stock/balance` |
| P15 | Sổ kho | bảng + lọc item/kho/ngày | `GET /stock/ledger` |
| P16 | Phiếu kho | list + detail đọc | `GET /stock-entries` (`stock_entry_type`), `GET /stock-entries/{id}` |
| P17 | Sổ bán | bảng + dòng tổng | `GET /reports/sales-register` |
| P18 | Sổ mua | bảng + dòng tổng | `GET /reports/purchase-register` |
| P19–P25 | Danh mục | **đầy đủ** qua `MasterCrudPage` (list, tạo, sửa, xoá, tắt) | `GET/POST /<m>`, `GET/PATCH/DELETE /<m>/{id}` |
| P26 | Người dùng | list + detail đọc | `GET /users`, `GET /users/{id}` |
| P27 | Toàn vẹn | nút chạy + bảng kết quả | `GET /reports/integrity` |
| — | 403 / 404 / lỗi chung | đầy đủ | — |

Bộ chứng từ ở Phase 1 dựng **một lần** qua `DocConfig` (`erp-document-ui` mục 1): `DocList` + `DocView` (chỉ đọc) + `ItemsTable` chỉ đọc; 8 loại chứng từ chỉ khác file `config.ts` (cột, filter, nhãn).

### 1F. Kiểm tra Phase 1
- [x] Vitest: `can()` đủ ma trận 4 role, `lib/decimal`, `lib/date`, chuẩn hoá `ApiError`, refresh chỉ gọi 1 lần khi 3 request cùng 401.
- [x] **Chạy** Playwright smoke (`e2e/smoke.spec.ts`; dùng user QA mỗi role do `global-setup.ts` tạo bằng `E2E_ADMIN_*`): đăng nhập → bấm mọi mục menu → trang có tiêu đề, không lỗi console, không 403; gõ tay route không có quyền → `/403`.
- [x] **Chạy** Playwright theme (`e2e/smoke.spec.ts`).
- [x] CI job `frontend`: `lint`, `typecheck`, `test`, `build` (+ kiểm `openapi.json` không lệch).
- [x] Cập nhật `docs/MiniERP_Progress.md` mục 2–3 và file này.

---

## 5. Phase 2 — Hoàn thiện trang

### 2A. Bộ chứng từ (theo `erp-document-ui`)
- [x] `DocForm` (RHF + Zod theo DTO mục 3.2, `useFieldArray` cho dòng, tổng ước tính bằng `decimal.js`), route `/new` + Draft sửa tại `/:id`.
- [x] `DocActions` (thay DocToolbar): Lưu (`POST`/`PUT`), Xoá (`DELETE`), Submit/Cancel (`POST /{id}/submit|cancel`), Close/Reopen (PO/SO).
- [x] Nút Tạo tiếp: `POST /purchase-receipts/from-purchase-order/{poId}`, `POST /purchase-invoices/from-purchase-receipt/{prId}`, `POST /delivery-notes/from-sales-order/{soId}`, `POST /sales-invoices/from-delivery-note/{dnId}` → điều hướng tới Draft mới.
- [x] Dialog Trả hàng: `POST /purchase-receipts/{id}/make-return` (`MakeReturnDto`), `POST /delivery-notes/{id}/make-return` (`MakeSalesReturnDto`).
- [x] Khối Liên kết: `GET /<doc>/{id}/connections`; "từ PO-0001" trên dòng (`*_item.parent`).
- [x] Thứ tự: P16 → P05 → P06 → P07 → P08 → P09 → P10.
- [x] DN/SO/phiếu kho xuất: tồn hiện có cạnh ô qty (`GET /stock/balance?item_id&warehouse_id`).

> File: `components/erp/doc/{DocForm,DocActions,ReturnDialog,form-values,use-doc-save}.ts(x)`; cấu hình `form` / `actions` / `editable` trong `modules/*/configs.tsx`; phiếu thu/chi `modules/payment/PaymentEntryForm.tsx`; người dùng `modules/admin/UserForms.tsx`. Phiếu trả (is_return) Draft không sửa được (backend chặn) → chỉ Xoá/Submit.

### 2B. Thu chi, công nợ
- [x] P11 form: chọn hoá đơn `GET /sales-invoices|purchase-invoices?outstanding=true&q=`, `POST/PUT /payment-entries`, submit/cancel; nút "Tạo phiếu thu/chi" trên hoá đơn mở form điền sẵn.
- [x] P12/P13: drill-down khách/NCC → hoá đơn còn nợ (`?customer_id=&outstanding=true`); ADMIN `POST /accounts/refresh-overdue`.

### 2C. Còn lại
- [x] P02 đủ khối (Việc cần làm, Chờ xử lý, tạo nhanh); nếu làm `GET /reports/dashboard` thì thay các lời gọi song song.
- [x] P03 điều hướng theo `ref_doctype` (hoá đơn, `Bin` → `/stock/balance?bin_id=`, Integrity).
- [x] P26 tạo/sửa user, khoá, đặt lại mật khẩu (`POST /users`, `PATCH /users/{id}`, `PUT /users/{id}/password`).
- [x] P17/P18 xuất CSV phía FE (toàn bộ kết quả lọc, BOM cho Excel); in hoá đơn/phiếu thu chi (`print.css`, nút In khi đã duyệt).
- [x] `CommandMenu` Ctrl+K (nhảy trang + tạo nhanh, lọc theo quyền).

## 6. Phase 3 — Chất lượng & deploy
- [x] Playwright: luồng Procure to Pay + Order to Cash trọn vòng qua UI (`e2e/flows.spec.ts`), smoke theo 3 role + 403, a11y form, theme — 7 test pass. Ma trận quyền chi tiết đã đối chiếu bằng script gọi API (khớp backend).
- [ ] (Sau) Mở rộng e2e cho các luồng còn lại ở Pages mục 4 (trả hàng, đóng/mở, phiếu kho) — các luồng này đã thử tay trên trình duyệt.
- [x] A11y: `Field` gắn `<Label htmlFor>` + `aria-describedby`/`aria-invalid` cho ô nhập, `role=group` cho ô chọn tuỳ biến; nút icon có `aria-label`; focus ring shadcn theo `--ring`; Ctrl+K. Toast chuyển xuống dưới phải (trước che nút thao tác).
- [ ] (Sau deploy) Đo Lighthouse trên bản Pages thật.
- [x] Code-split theo route (`lazy` + `Suspense` ở AppShell) + `manualChunks` vendor: chunk app ban đầu 988 KB → 52 KB + 1 chunk vendor (~270 KB gzip, cache riêng). Không tách vendor nhiều chunk: phụ thuộc vòng làm trắng trang. E2E chạy được cả trên bản build (`vite preview` + `E2E_BASE_URL=http://localhost:4173`).
- [x] Cấu hình deploy free: `render.yaml` (backend Docker, Render), Neon Postgres, Cloudflare Pages (`public/_headers`); hướng dẫn ở README gốc mục "Deploy miễn phí".
- [ ] **User làm:** tạo tài khoản Neon / Render / Cloudflare, nối repo, điền env, seed → thêm link demo vào README.

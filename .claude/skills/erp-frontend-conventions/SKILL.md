---
name: erp-frontend-conventions
description: Quy ước code frontend Mini ERP (React 19 + Vite + TypeScript, thư mục `frontend/`) — stack, cấu trúc thư mục theo module, client API sinh từ OpenAPI của backend, đăng nhập + refresh token xoay vòng, xử lý lỗi 400/401/403/409, ẩn/hiện theo 4 role, tiền/số lượng là chuỗi Decimal, ngày theo giờ Việt Nam, chữ status giữ theo ERPNext. Dùng khi tạo trang/màn hình/component/hook FE, gọi API backend, làm form, hoặc review code trong `frontend/`.
---

# Frontend Conventions (Mini ERP)

> Đọc trước: `docs/MiniERP_Frontend_Pages.md` (danh sách trang: route, quyền, API, tình huống — làm trang nào thì bám mục đó), `docs/MiniERP_Overview.md` (nghiệp vụ), `docs/MiniERP_Roles.md` (ma trận quyền — nguồn sự thật cho ẩn/hiện), `docs/todo/todo.md`, **`docs/todo/frontend-todo.md`** (checklist FE theo phase, hệ thống theme, layout, bảng DTO/endpoint).
> Màn chứng từ (PO/PR/PINV/SO/DN/SINV/PE/STE) xem thêm skill `erp-document-ui`.
> Skill chung đi kèm: `shadcn`, `tanstack-query-expert`, `frontend-architecture`, `frontend-data-contracts`, `zod-validation-expert`, `react-ui-patterns`, `vitest-skill`, `playwright-skill`. Khi skill chung mâu thuẫn với file này → **file này thắng**.

## 1. Stack (đã chốt)

| Việc | Thư viện |
|---|---|
| Khung | React 19, Vite, TypeScript strict |
| UI | shadcn/ui + Tailwind CSS v4, icon `lucide-react`, toast `sonner` |
| Bảng | TanStack Table (phân trang **phía server**) |
| Router | React Router (data router, `createBrowserRouter`) |
| Server state | TanStack Query |
| Form | React Hook Form + Zod (`@hookform/resolvers/zod`) |
| API client | `openapi-typescript` (sinh type) + `openapi-fetch` |
| Test | Vitest + Testing Library (unit), Playwright (e2e trọn luồng) |

Không thêm Redux/Zustand: server state ở TanStack Query, state UI ở component / URL. Chỉ thêm store nhỏ cho phiên đăng nhập (context).

## 2. Cấu trúc thư mục

```
frontend/src/
  styles/         # tokens.css, themes.css, tailwind.css, print.css — mọi màu/kích thước là CSS variable
  app/            # router.tsx, providers.tsx (QueryClient, Auth, Theme, Toaster), nav.ts, layout/, theme/
  api/
    schema.d.ts   # SINH TỰ ĐỘNG — không sửa tay
    client.ts     # openapi-fetch + middleware auth/refresh/lỗi — chỗ DUY NHẤT gọi mạng
    errors.ts     # ApiError, parse message string | string[]
  auth/           # AuthProvider, useAuth, RequireAuth, RequireRole, can()
  components/
    ui/           # shadcn sinh ra
    erp/          # DataTable, StatusBadge, Money, Qty, DateText, LinkSelect, DocToolbar…
  lib/            # decimal.ts, date.ts, format.ts
  modules/
    master/       # items, item-groups, uoms, warehouses, customers, suppliers, modes-of-payment
    buying/       # purchase-orders, purchase-receipts, purchase-invoices
    selling/      # sales-orders, delivery-notes, sales-invoices
    payment/      # payment-entries, accounts (receivable/payable)
    stock/        # stock-entries, balance, ledger
    report/       # sales-register, purchase-register, integrity
    admin/        # users
    notification/
```

Mỗi DocType: `api.ts` (query/mutation hooks + query keys) · `List.tsx` · `Form.tsx` / `Detail.tsx` · `schema.ts` (Zod) · `index.ts` (barrel). Tên file component PascalCase, còn lại kebab-case.

## 3. API client

- Sinh type: **backend** `npm run openapi:dump` (ghi `frontend/openapi.json`, không cần chạy server) → **frontend** `npm run gen:api` (ghi `src/api/schema.d.ts`). Backend đổi DTO/route → chạy cả hai rồi để `tsc` báo chỗ hỏng; CI fail nếu 2 file này lệch.
- Gốc API: `VITE_API_ORIGIN` (trống = cùng origin; dev dùng Vite proxy `/api` → `:3000`). Path trong schema đã có tiền tố `/api`.
- Hook CRUD: `resource()` ở `api/resource.ts` (`useList/useOne/useCreate/useUpdate/useRemove/useAction/useConnections`); khai báo từng resource trong `modules/<x>/api.ts`. Invalidate liên quan ở `api/invalidation.ts`.
- Màn chứng từ: một `IDocConfig` (`components/erp/doc/types.ts`) → `DocList` + `DocDetail`; danh mục: `IMasterConfig` → `MasterCrudPage`.
- Component **không** gọi `fetch` trực tiếp; luôn qua hook trong `modules/<x>/api.ts` → `client.ts`.
- Danh sách trả `{ data, total, page, page_size }`; query `page` (từ 1), `page_size` ≤ **100**, `q` tìm kiếm. Dropdown chọn master dùng tìm kiếm `q` + debounce, không tải hết.
- Query key: `[doctype, 'list', params]`, `[doctype, 'detail', id]`. Sau mutation submit/cancel/close/tạo-từ → invalidate cả doctype đó **và** doctype nguồn/đích (vd. submit PR → invalidate `purchase-orders`, `stock-balance`).
- Không optimistic update cho chứng từ: backend tính status / `per_*` / tồn — luôn lấy lại từ server.

## 4. Auth

- `POST /auth/login` nhận `{ email, password }` → `{ access_token, access_token_expires_in, refresh_token, … }`. Access 15 phút, refresh 7 ngày, **xoay vòng** (mỗi lần refresh trả token mới, token cũ chết; dùng lại token cũ → backend thu hồi mọi phiên).
- Lưu: access token trong bộ nhớ; refresh token trong `localStorage` (backend nhận qua body, không cookie).
- Middleware `client.ts`: gặp 401 → gọi `/auth/refresh` **một lần duy nhất cho mọi request đang chờ** (dùng chung 1 promise, tránh 2 refresh song song làm backend coi là token bị lộ) → thử lại request. Refresh lỗi → xoá token, về `/login?next=…`.
- Sau login gọi `GET /auth/me` lấy user + `roles`. Role trong JWT chỉ để hiển thị; backend luôn đọc role từ DB — **FE ẩn nút chỉ là UX, không phải bảo mật**.
- Logout: `POST /auth/logout { refresh_token }` rồi xoá local, `queryClient.clear()`.

## 5. Phân quyền trên FE

- 4 role: `ADMIN`, `STOCK`, `SALES`, `PURCHASE`; user có nhiều role, quyền = hợp; `ADMIN` qua hết.
- Một chỗ duy nhất `auth/permissions.ts` chép ma trận từ `docs/MiniERP_Roles.md`: `can(user, 'purchase-order', 'write' | 'read')`. Menu, route (`<RequireRole>`), nút đều hỏi `can()`. Đổi quyền ở backend → sửa cả file này + Roles.md.
- Phiếu thu/chi: tạo `Receive` cần SALES, `Pay` cần PURCHASE.
- 403 từ backend vẫn phải xử lý (role vừa bị đổi): toast "Bạn không có quyền" + refetch `/auth/me`.

## 6. Lỗi

Backend trả `{ statusCode, message: string | string[] }`.

| Mã | Xử lý |
|---|---|
| 400 | `message` mảng → hiện **tất cả** (backend gom mọi lỗi validate một lần); gắn vào field nếu nhận ra tên field, còn lại hiện khối lỗi đầu form |
| 401 | refresh như mục 4 |
| 403 | toast + refetch quyền |
| 404 | trang "Không tìm thấy" |
| 409 | hiện nguyên `message` (trùng mã/tên; master đã dùng → gợi ý bật `disabled` thay vì xoá; chứng từ đã đổi trạng thái → refetch) |
| 429 | "Thử lại sau ít phút" (login/refresh bị giới hạn) |

Message backend đã là tiếng Việt → hiện thẳng, không dịch.

## 7. Dữ liệu số & ngày

- Tiền, số lượng, đơn giá về dạng **chuỗi Decimal** (`"1250000.00"`, qty 3 số lẻ, rate 6 số lẻ). **Không** `parseFloat` để cộng/nhân. Hiển thị bằng `Intl.NumberFormat('vi-VN')` trên chuỗi; tổng dòng trên form chỉ là ước tính hiển thị (dùng `decimal.js`), số thật lấy từ backend sau khi lưu. Gửi lên cũng là chuỗi.
- Ngày giờ backend lưu UTC; hiển thị theo `Asia/Ho_Chi_Minh`, dạng `dd/MM/yyyy`. Lọc ngày gửi `YYYY-MM-DD`.
- `posting_date` **không gửi** — backend tự đặt (ngày submit).
- `payment_type`, đối tác của phiếu thu/chi **không gửi** — backend suy từ hoá đơn.

## 8. Chữ & giao diện

- Giá trị enum/status giữ nguyên chữ ERPNext khi gửi/lọc (`"To Bill"`, `"Material Receipt"`); hiển thị qua bảng nhãn tiếng Việt trong `lib/labels.ts`, không đổi giá trị.
- Toàn bộ UI tiếng Việt. Mỗi trang: tiêu đề, breadcrumb, trạng thái loading (skeleton bảng), rỗng, lỗi (theo `react-ui-patterns`).
- Bảng danh sách: filter nằm trên URL search params (F5 / chia sẻ link giữ nguyên bộ lọc).
- Màu theo token (`styles/tokens.css`, `themes.css` — `frontend-todo.md` mục 1): component chỉ dùng token (`bg-primary`, `text-tone-danger-fg`), **không** màu Tailwind thô (`bg-blue-500`), không `style={{}}` màu cứng. Status dùng `StatusBadge` (tone lấy từ `lib/labels.ts`). Đổi màu = sửa `themes.css`.
- Menu, breadcrumb, quyền route lấy từ một nguồn `app/nav.ts`.

## 9. Test

- Vitest: `lib/decimal`, `lib/date`, `can()`, parse lỗi, reducer form chứng từ.
- Playwright: chạy với backend + seed demo (`seed:demo`, `seed:demo-docs`), tài khoản demo mỗi role; luồng chính PO → PR → PINV → PE và SO → DN → SINV → PE, cộng kiểm tra ẩn nút theo role.
- CI job `frontend` phải xanh: `lint`, `tsc -b`, `vitest run`, `build`.

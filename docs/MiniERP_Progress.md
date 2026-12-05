# Mini ERP – Tiến độ dự án

> Bản tóm tắt cho người/AI mới vào dự án: đang ở đâu, còn gì, đích cuối là gì. Cập nhật: 2026-12-05.
> Đọc tiếp: [MiniERP_Overview.md](MiniERP_Overview.md) (tài liệu chính) · [MiniERP_Schema.md](MiniERP_Schema.md) · [MiniERP_Roles.md](MiniERP_Roles.md) · [todo/todo.md](todo/todo.md) (việc còn lại) · [MiniERP_Frontend_Pages.md](MiniERP_Frontend_Pages.md) (danh sách trang FE) · [todo/frontend-todo.md](todo/frontend-todo.md) (checklist FE theo phase).

## 1. Mục tiêu cuối cùng

Một hệ thống **Mini ERP kho + mua bán** chạy thật trên mạng, làm project chính cho CV:

- Backend mô phỏng lõi ERPNext (chứng từ, sổ kho, giá vốn, công nợ), đúng tên DocType/field/status để sau dễ chuyển sang ERPNext/Odoo.
- Frontend để người dùng thao tác trọn luồng mua → nhập kho → bán → xuất kho → thu/chi tiền.
- Deploy công khai (HTTPS) kèm dữ liệu demo, có link + tài khoản demo để đưa vào CV.
- Chứng minh được chất lượng: test tự động, CI xanh, tài liệu rõ ràng.

## 2. Các mục tiêu nhỏ

| # | Mục tiêu | Trạng thái |
|---|---|---|
| 1 | Thiết kế: ý tưởng, phạm vi tinh gọn, schema DB, phân quyền 4 role | ✅ Xong |
| 2 | Nền tảng: NestJS + Prisma + Postgres, Document Core (docstatus, naming series, lock) | ✅ Xong |
| 3 | Auth: JWT + refresh xoay vòng, 1 user nhiều role, thu hồi token ngay | ✅ Xong |
| 4 | Master data: Item, Warehouse, Customer, Supplier, UOM, Mode of Payment… | ✅ Xong |
| 5 | Stock: Stock Ledger + Bin, Moving Average, Stock Entry, chặn tồn âm | ✅ Xong |
| 6 | Buying (Procure to Pay): PO → PR (+ trả hàng) → PINV | ✅ Xong |
| 7 | Selling (Order to Cash): SO → DN (+ trả hàng) → SINV | ✅ Xong |
| 8 | Payment: phiếu thu/chi, công nợ phải thu/phải trả theo tuổi nợ | ✅ Xong |
| 9 | Job nền + thông báo: BullMQ (tồn thấp, quá hạn, kiểm tra toàn vẹn) | ✅ Xong |
| 10 | Báo cáo: PostgreSQL view, Sales/Purchase Register, user chỉ đọc cho Power BI | ✅ Xong |
| 11 | Chất lượng: unit + e2e, Swagger đầy đủ, CI GitHub Actions | ✅ Xong |
| 12 | Vận hành: Docker Compose, log có request id, graceful shutdown, kiểm tra env, seed demo | ✅ Xong |
| 13 | **Deploy** | 🔄 Đã chọn combo free: Cloudflare Pages + Render (`render.yaml`) + Neon, không Redis. Code + hướng dẫn xong (README "Deploy miễn phí"); chờ user tạo tài khoản, điền env, seed |
| 14 | **Frontend** (React 19 + Vite) | ✅ Phase 1 (`31adacb`), Phase 2 (`d384308`), Phase 3: Playwright (smoke 3 role, luồng mua/bán qua UI, a11y, theme), code-split (chunk app 52 KB), a11y form |
| 15 | Dashboard Power BI trên các view `v_*` | ⏸ Tuỳ chọn, backend đã sẵn sàng |

## 3. Tiến độ hiện tại

**Backend: xong toàn bộ nghiệp vụ, chỉ còn deploy.**

| Chỉ số | Giá trị |
|---|---|
| Module | auth, master, stock, buying, selling, payment, notification, report |
| DB | 29 bảng, 6 view báo cáo, 5 migration |
| API | 130 endpoint, đủ trên Swagger `/api/docs` (gồm API phục vụ FE: filter, connections, tồn thấp) |
| Test | 60 unit + 181 e2e trên Postgres thật (+2 test Redis chạy trong CI) |
| CI | 3 job song song (check · e2e · frontend), xanh ở commit `37b4611` |
| Thời gian | Bắt đầu 2026-11-26, backend hoàn thành 2026-12-05 |

Mốc commit chính (mới nhất ở trên):

| Commit | Nội dung |
|---|---|
| `37b4611` | Thu hồi token ngay, kiểm tra toàn vẹn dữ liệu, seed chứng từ demo, gộp docs |
| `50bd48b` | Graceful shutdown, CORS/proxy, log pino, user BI chỉ đọc, `prisma.config.ts` |
| `e7eca24` | View báo cáo, Sales/Purchase Register, test Redis thật |
| `f98cdf3` | Bảo mật, Docker Compose, CI, seed demo, README |
| `b7fb356` | BullMQ + thông báo |
| `1dd7bd4` | Payment + công nợ |
| `9dd94c1` · `f8aa659` | Selling · Buying |
| `39e0870` | Stock |
| `3436c2c` · `d071564` | Master data · Auth |
| `b147c1c` | Khởi tạo dự án |

## 4. Bước tiếp theo (theo thứ tự)

1. **Deploy** theo README mục "Deploy miễn phí": Neon → Render Blueprint → Cloudflare Pages → seed từ máy local trỏ vào Neon → đặt `CORS_ORIGIN`.
2. **Frontend.** Làm theo [todo/frontend-todo.md](todo/frontend-todo.md): Phase 1 MVP skeleton (theme, layout, auth, 27 trang gọi API thật) → Phase 2 hoàn thiện trang → Phase 3 e2e + deploy. 27 trang theo [MiniERP_Frontend_Pages.md](MiniERP_Frontend_Pages.md) (route, quyền, API, tình huống, thứ tự làm). API phục vụ FE đã có (chỉ còn dashboard tuỳ chọn).
3. **Deploy frontend**, đặt `CORS_ORIGIN`, cập nhật README với link demo + tài khoản demo.
4. (Tuỳ chọn) Dashboard Power BI, cache báo cáo khi có số đo chậm, đa công ty (`company_id`).

## 5. Ghi chú cho AI làm tiếp

- Quy ước code + bài học: skill `.claude/skills/nest-module-conventions`, `erp-document-lifecycle`, `stock-ledger`, `erpnext-reference`.
- Frontend / API cho FE: skill `erp-frontend-conventions`, `erp-document-ui`, `erp-api-for-frontend` (kèm skill chung `shadcn`, `tanstack-query-expert`, `frontend-architecture`, `frontend-data-contracts`, `zod-validation-expert`, `react-ui-patterns`, `vitest-skill`, `playwright-skill`, `api-contract-testing`, `intended-vs-implemented` lấy từ sickn33/antigravity-awesome-skills).
- `playwright-skill` cần cài một lần trước khi dùng: `npm run setup` trong thư mục skill (tải Playwright + Chromium).
- Đọc `docs/todo/todo.md` đầu mỗi phiên. Làm xong việc gì thì cập nhật cả file này (mục 2–3) và `todo.md`.
- Chạy e2e cần DB `_test`: `npm run test:db:prepare` rồi `npm run test:e2e` (trong `backend/`).
- Không commit `.env`, thư mục `CV/` nằm ngoài git.

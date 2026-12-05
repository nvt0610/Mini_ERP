# Mini ERP – Kho & Bán hàng

> Tài liệu chính của dự án: ý tưởng, phạm vi, nghiệp vụ, cách cài đặt, quyết định. Đi kèm:
> [MiniERP_Schema.md](MiniERP_Schema.md) (DB) · [MiniERP_Roles.md](MiniERP_Roles.md) (phân quyền) · [todo/todo.md](todo/todo.md) (việc còn lại) · [MiniERP_Progress.md](MiniERP_Progress.md) (tiến độ).
> Tên DocType / field / status giữ theo ERPNext: https://docs.frappe.io/erpnext

## 1. Ý tưởng & mục tiêu
- Backend quản lý kho + mua bán cho shop / doanh nghiệp nhỏ, mô phỏng lõi **ERPNext/Odoo** (đặt tên, luồng chứng từ, sổ kho) → sau dễ chuyển sang ERPNext/Odoo.
- Mục tiêu: luyện NestJS + tư duy ERP, project chính cho CV.
- Phạm vi: **bản tinh gọn** — giữ 100% lõi ERP, cắt phần tiện ích (mục 4).

## 2. Stack
| Lớp | Công nghệ |
|---|---|
| Backend | NestJS 11, TypeScript, Prisma 6 (`prisma.config.ts`), PostgreSQL 17 |
| Job nền | BullMQ + Redis (không có Redis → chạy inline sau commit) |
| Auth | JWT access 15 phút + refresh token xoay vòng, 4 role, 1 user nhiều role |
| API docs | Swagger `/api/docs`, OpenAPI JSON `/api/docs-json` |
| Vận hành | Docker Compose, Dockerfile nhiều tầng, pino log JSON + request id, helmet, rate limit |
| Test / CI | Jest (unit), Supertest + Postgres thật (e2e), GitHub Actions 3 job song song |

## 3. Cốt lõi ERP (không được tỉa)
| Thành phần | Vì sao |
|---|---|
| `docstatus` 0 Draft → 1 Submitted → 2 Cancelled | Vòng đời chứng từ |
| Submit/Cancel trong **1 transaction** | Chứng từ và sổ kho luôn khớp |
| Cancel = đảo ngược, không xoá | Sổ sách bất biến |
| Naming series (`PO-0001`…) | Truy vết |
| **Stock Ledger Entry + Bin**, giá vốn **Moving Average** | Tồn = tổng sổ |
| Lock Bin + chặn tồn âm | Xử lý đồng thời |
| PO → PR → PINV → Payment | Procure to Pay |
| SO → DN → SINV → Payment | Order to Cash |
| Tạo chứng từ sau **từ** chứng từ trước + link theo dòng | `per_received`, `per_delivered`, `per_billed` |
| Trả hàng phía kho (PR/DN `is_return`) | Đảo ngược có kiểm soát |
| Stock Entry Receipt / Issue / Transfer | Nhập/xuất/chuyển ngoài mua bán |

## 4. Tinh gọn so với ERPNext
| Thành phần | ERPNext | Bản này |
|---|---|---|
| Phân quyền | Role Permission theo DocType | 4 role cố định ADMIN / STOCK / SALES / PURCHASE, 1 user nhiều role + `@Roles()` |
| Audit | `audit_log` JSON | `created_by/updated_by/created_at/updated_at` |
| Item Group, Warehouse | Cây | Phẳng |
| UOM | Có quy đổi | 1 item 1 UOM |
| Giá | Price List + Item Price | `standard_buying_rate/selling_rate` trên Item |
| Tồn đầu kỳ | Stock Reconciliation | Stock Entry – Material Receipt |
| Payment | 1 phiếu ↔ nhiều HĐ, trả trước | 1 phiếu ↔ 1 HĐ, trả nhiều lần |
| Notification | WebSocket + email | In-app, frontend polling |
| Báo cáo | Prepared Report nền | PostgreSQL View + query trực tiếp (không cache) |
| Định giá lại | Repost Item Valuation, posting lùi ngày | Không repost; ngày chứng từ = ngày submit |

**Không làm:** Role Profile, Document Follow, Prepared Report, Amend, Stock Reconciliation, Debit/Credit Note, Update Stock trên Invoice, email/WebSocket, Payment Order/Request, FIFO, GL/kế toán, thuế, đa tiền tệ, serial/batch, Quotation, Material Request, Workflow duyệt, BOM/Work Order, cache Redis cho báo cáo.

## 5. Module

Mỗi module: `backend/src/modules/<tên>`, e2e `backend/test/<tên>.e2e-spec.ts`. Endpoint đầy đủ xem Swagger.

### 5.1 Auth & người dùng
- Login → access token (JWT HS256, 15 phút) + refresh token (ngẫu nhiên, 7 ngày, chỉ lưu SHA-256). `refresh` xoay vòng; dùng lại token đã xoay → thu hồi mọi phiên của user (phát hiện bị lộ).
- Mật khẩu băm scrypt. Sai email hay sai mật khẩu cùng một lỗi 401. `login` / `refresh` giới hạn `AUTH_RATE_LIMIT` lần/phút/IP (429).
- **Guard kiểm tra user mỗi request**: user bị khoá → 401 ngay; đổi / đặt lại mật khẩu → `token_version` tăng, access token cũ 401 ngay; đổi role → áp dụng ngay (role đọc từ DB, không tin role trong token).
- ADMIN quản lý user (`/api/users`): tạo, gán nhiều role, khoá, đặt lại mật khẩu. Luôn còn ít nhất 1 ADMIN hoạt động (khoá dòng, an toàn khi song song).
- ADMIN đầu tiên: `npm run prisma:seed`.

### 5.2 Document Core (mọi chứng từ) — `src/common/document`
- Draft: sửa/xoá tự do, chưa tác động gì. Submit: khoá + chạy nghiệp vụ trong 1 transaction. Cancel: đảo ngược.
- Không cancel được nếu còn chứng từ sau đã submit link vào (vd. PR có PINV, DN có phiếu trả, hoá đơn có phiếu thu).
- Naming series `PO- PR- PINV- SO- DN- SINV- PE- STE-`: cấp nguyên tử khi tạo Draft (`nextDocName`).
- Lock theo thứ tự cố định: chứng từ đang thao tác → chứng từ nguồn (PR → PO, PINV → PR → PO) → Bin. Gom mọi lỗi validate rồi trả 400 một lần.
- "Create from": copy dòng = phần còn lại của dòng nguồn, giữ link dòng nguồn; kiểm tra vượt thật sự diễn ra lúc submit.
- Status / `per_*` là giá trị dẫn xuất, tính bằng hàm thuần (`status.ts`), có CHECK khớp `docstatus`.
- **Danh sách chứng từ** (filter chung `DocListQueryDto`): `q` (số chứng từ), `docstatus`, `from_date`/`to_date` (posting_date), `status` một hoặc nhiều giá trị (`?status=Unpaid&status=Overdue` hoặc `?status=Unpaid,Overdue`, sai tập giá trị của loại chứng từ → 400); thêm theo loại: lọc chứng từ nguồn (`purchase_order_id`, `purchase_receipt_id`, `sales_order_id`, `delivery_note_id`), hoá đơn `outstanding=true` (đã submit, còn nợ).
- **Liên kết** `GET /<doc>/:id/connections` (PO, PR, PINV, SO, DN, SINV, PE): `sources` / `targets` / `returns` / `payments`, suy từ link dòng + `return_against` + `reference_id`; chỉ trả chứng từ user được xem (STOCK xem PO không thấy hoá đơn). Dòng PR/PINV/DN/SINV trả kèm `parent { id, name }` của dòng nguồn.

### 5.3 Master Data — `/api/item-groups, uoms, warehouses, items, customers, suppliers, modes-of-payment`
- Đọc: mọi user. Ghi: Item/Item Group/UOM/Warehouse → STOCK; Customer → SALES; Supplier → PURCHASE; Mode of Payment → ADMIN.
- Xoá chỉ khi chưa được dùng (FK RESTRICT) → nếu đã dùng thì 409, gợi ý `disabled`. Trùng tên/mã → 409.
- Item: `item_code` không sửa được; đã có sổ kho thì không đổi `uom_id` / `is_stock_item`.

### 5.4 Stock — `/api/stock-entries`, `/api/stock/balance`, `/api/stock/ledger`
- Chỉ **PR, DN, Stock Entry** làm đổi tồn, qua `StockLedgerService.post / cancel` (trong transaction của chứng từ).
- Submit: lock Bin (`SELECT … FOR UPDATE`, thứ tự cố định → không deadlock) → chặn tồn âm (báo rõ item/kho) → Moving Average → ghi SLE → cập nhật Bin.
- Cancel: đánh `is_cancelled` SLE gốc rồi ghi SLE đảo ngược (partial unique index chống ghi trùng), cùng transaction với `docstatus = 2`.
- Stock Entry: Receipt (bỏ trống giá → giá mua chuẩn), Issue, Transfer (kho đích nhận đúng giá vừa xuất); Issue/Transfer ghi giá vốn thực tế vào `basic_rate`.
- Báo cáo: tồn kho (mọi role; kèm `min_qty`, `below_min_qty`, lọc `below_min=true`, `bin_id` — id trong thông báo `STOCK_LOW`), sổ kho (ADMIN, STOCK; ẩn bút toán huỷ; lọc theo ngày giờ VN).

### 5.5 Buying – Procure to Pay — `/api/purchase-orders, purchase-receipts, purchase-invoices`
```
PO ──► PR (kho +) ──► PINV (phải trả +) ──► PE Pay (phải trả −)
        ↺ PR return (kho −)
```
- PO: submit, cancel, `close` / `reopen` (đóng → không nhận / lên hoá đơn tiếp).
- PR từ PO (phần chưa nhận): nhập kho, cộng `received_qty`; chặn nhận vượt, khác NCC, PO đã đóng.
- Trả hàng mua (`make-return`): qty âm, xuất kho theo **giá nhập gốc**; PO trừ `received_qty` (số ròng), cộng `returned_qty`; huỷ phiếu trả bị chặn nếu đã nhận bù.
- PINV từ PR: dòng giữ link PR + PO; `outstanding_amount` = tổng; status Unpaid / Overdue.
- Quyền: ghi ADMIN, PURCHASE; STOCK xem PO, PR.

### 5.6 Selling – Order to Cash — `/api/sales-orders, delivery-notes, sales-invoices`
```
SO ──► DN (kho −) ──► SINV (phải thu +) ──► PE Receive (phải thu −)
        ↺ DN return (kho +)
```
- SO giá mặc định = giá bán chuẩn; `close` / `reopen` như PO. Luôn đi qua DN.
- DN: xuất kho theo **giá vốn bình quân** (không theo giá bán), chặn âm kho, cộng `delivered_qty`.
- Khách trả hàng: nhập lại kho theo **giá vốn lúc xuất** (lấy từ SLE xuất gốc).
- Quyền: ghi ADMIN, SALES; STOCK xem SO, DN.

### 5.7 Payment — `/api/payment-entries`, `/api/accounts/receivable|payable`
- 1 phiếu ↔ 1 hoá đơn, 1 hoá đơn trả nhiều lần: Unpaid → Partly Paid → Paid (quá hạn còn nợ vẫn Overdue). Cancel cộng lại công nợ.
- Client chỉ gửi hoá đơn, phương thức, số tiền (bỏ trống = trả hết); **`payment_type` / đối tác suy từ hoá đơn**.
- Submit lock phiếu → lock hoá đơn → kiểm tra lại số còn nợ (2 phiếu song song không trả vượt).
- Phiếu thu cần SALES, phiếu chi cần PURCHASE (ADMIN cả hai); danh sách chỉ hiện loại phiếu mình có quyền.
- Công nợ theo đối tác, tuổi nợ 0–30 / 31–60 / >60 ngày (từ hạn thanh toán, không có hạn thì từ ngày hoá đơn).

### 5.8 Job nền & thông báo — `src/common/jobs`, `/api/notifications`
- `JobsService`: có `REDIS_URL` → BullMQ (retry 3 lần, backoff, cron theo `APP_TIMEZONE`); không có → chạy ngay sau commit. Chỉ enqueue sau commit, payload chỉ có id, job lỗi không làm hỏng request.
| Job | Khi nào | Việc |
|---|---|---|
| `stock.check-low` | Sau submit/cancel Stock Entry, PR, DN | Bin < `min_qty` → `STOCK_LOW` cho STOCK + ADMIN |
| `invoice.refresh-overdue` | 00:05 hằng ngày / `POST /api/accounts/refresh-overdue` | Đánh Overdue → `INVOICE_OVERDUE` cho SALES / PURCHASE + ADMIN |
| `integrity.check` | 01:00 hằng ngày / `GET /api/reports/integrity` | Kiểm tra toàn vẹn (5.9) → lệch thì `DATA_INTEGRITY` cho ADMIN |
- Không spam: còn thông báo chưa đọc cùng loại & cùng đối tượng thì không tạo thêm. User chỉ thấy / đánh dấu đọc thông báo của mình.

### 5.9 Báo cáo — PostgreSQL View
- View (migration `report_views`): `v_sales_register`, `v_purchase_register`, `v_stock_balance` (kèm `below_min_qty`), `v_stock_ledger` (ẩn bút toán huỷ), `v_accounts_receivable`, `v_accounts_payable` (kèm `age_days` theo giờ VN).
- API: Sales Register (ADMIN, SALES), Purchase Register (ADMIN, PURCHASE) — lọc ngày / đối tác / status / tìm kiếm, kèm tổng trên toàn bộ kết quả.
- Power BI: `npm run db:bi-user` tạo user PostgreSQL chỉ `SELECT` được view `v_*` (bảng gốc bị từ chối).
- **Kiểm tra toàn vẹn** (ADMIN): Bin = Σ sổ kho; công nợ hoá đơn = tổng − thanh toán; `received/delivered/billed_qty` trên PO/SO = Σ chứng từ sau. Chỉ đọc, không tự sửa.

## 6. Flow tổng
```
Master Data (+ Stock Entry Receipt làm tồn đầu kỳ)
 ├─ PO → PR (kho +) → PINV (phải trả +) → PE Pay
 │        ↺ PR return (kho −)
 ├─ SO → DN (kho −) → SINV (phải thu +) → PE Receive
 │        ↺ DN return (kho +)
 ├─ Stock Entry: Receipt / Issue / Transfer
 └─ Sau commit → Job → Thông báo · View báo cáo → API / Power BI
```

## 7. Vận hành & kiểm thử
| Việc | Cách |
|---|---|
| Chạy cả hệ thống | `docker compose up -d --build` (Postgres + Redis + backend, tự `migrate deploy`) |
| Dữ liệu | `seed:prod` (ADMIN) · `seed:demo:prod` (master data + user mỗi role) · `seed:demo-docs:prod` (chứng từ mẫu qua service thật) |
| Cấu hình | Biến môi trường kiểm tra lúc khởi động (`src/config`): `CORS_ORIGIN`, `TRUST_PROXY`, `LOG_LEVEL`, `REDIS_URL`, `APP_TIMEZONE`… — xem `.env.example` |
| Log | pino: JSON ở production, mỗi request kèm `x-request-id`, không ghi Authorization |
| Tắt máy | `enableShutdownHooks` + node là PID 1 → `docker stop` đóng BullMQ, Prisma êm |
| Test | Unit: giá vốn, status, tuổi nợ, ngày nghiệp vụ, cấu hình. E2E trên Postgres thật (DB `_test`): vòng đời, vượt số lượng, cancel ngược chiều, trả hàng, request song song, bất biến, phân quyền, trọn vòng P2P / O2C; BullMQ + Redis thật trong CI |
| CI | `backend-check` (lint, build, unit) ‖ `backend-e2e` (Postgres + Redis) ‖ `frontend` |

## 8. Chừa đường mở rộng
- Query qua service → sau thêm filter `company_id` (SaaS) một chỗ; request context gom một chỗ (`RequestContext`).
- Báo cáo là View tên rõ → công cụ BI đọc thẳng bằng user read-only.
- UUID khoá chính, thời gian UTC, ngày nghiệp vụ theo `APP_TIMEZONE`.
- Đối chiếu source: `erpnext/stock/stock_ledger.py`, `erpnext/stock/doctype/bin`; Odoo: `stock.move`, `stock.quant`.

## 9. Quyết định đã chốt
| # | Quyết định | Theo ERPNext |
|---|---|---|
| 1 | Cấp `name` (naming series) ngay khi tạo Draft; xoá Draft thì số bị nhảy, không tái dùng | Có (autoname khi insert) |
| 2 | Không repost, không posting lùi ngày (mục 4) | Không — đơn giản hoá có chủ đích |
| 3 | Dòng PO/SO: `received_qty`/`delivered_qty` là số **ròng** (return trừ), `returned_qty` là tổng đã trả. Return cộng `returned_qty` cả dòng PR/DN gốc lẫn dòng PO/SO → `per_*`, status tính lại; không đụng hoá đơn | Có |
| 4 | Prisma giữ tên bảng/field snake_case như schema; tiền `Decimal(18,2)`, qty `Decimal(18,3)`, rate/valuation `Decimal(18,6)`, `per_*` `Decimal(5,2)` | Có (fieldname snake_case) |
| 5 | Status lưu dạng dẫn xuất, khớp `docstatus` (CHECK): PO `Draft / To Receive and Bill / To Bill / To Receive / Completed / Closed / Cancelled` (SO: `To Deliver and Bill / To Bill / To Deliver`); PR/DN `Draft / To Bill / Completed / Return / Return Issued / Cancelled`; invoice `Draft / Unpaid / Partly Paid / Paid / Overdue / Cancelled` | Có |
| 6 | `STOCK_LOW` gửi cho user role STOCK và ADMIN | Gần đúng (ERPNext gửi Stock Manager) |
| 7 | Trả hàng để hoàn tiền / không giao tiếp → **Close** PO/SO bằng tay. Tiền hoàn cần Credit/Debit Note (ngoài phạm vi), hoá đơn giữ nguyên công nợ | Có (Close) |
| 8 | `posting_date` không nhận từ client: Draft = ngày tạo/sửa, **submit đặt lại = ngày submit**; "hôm nay" theo `APP_TIMEZONE` (mặc định Asia/Ho_Chi_Minh), lọc báo cáo theo ngày cũng vậy | Gần đúng (ERPNext lấy giờ submit, cho sửa nếu bật "Edit Posting Date") |
| 9 | API trả và nhận đúng chữ ERPNext cho loại/trạng thái ("Material Receipt", "To Bill"…) — DB lưu text + CHECK | Có |
| 10 | Phiếu thu/chi: `payment_type`, đối tác suy từ hoá đơn, client không gửi | — (chặn dữ liệu lệch) |
| 11 | Access token bị vô hiệu ngay khi user bị khoá / đổi mật khẩu; role đọc từ DB mỗi request (đổi 1 query/request lấy an toàn) | Gần đúng (ERPNext dùng session server) |
| 12 | Không cache báo cáo: dữ liệu nhỏ, query đủ nhanh; cache cần xoá khi chứng từ đổi — làm khi có số đo chậm | — |

## 10. Tham khảo
PO/PR/PINV/Return: docs.frappe.io/erpnext/{purchase-order, purchase-receipt, purchase-invoice, purchase-return} ·
SO/DN/SINV/Return: {sales-order, delivery-note, sales-invoice, sales-return} ·
{payment-entry, stock-entry, stock-ledger-entries-of-cancelled-vouchers}

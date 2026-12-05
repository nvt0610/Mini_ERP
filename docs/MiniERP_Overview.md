# Mini ERP – Kho & Bán hàng (tài liệu tổng)

> Gộp từ `MiniERP_Idea.md`, `MiniERP_Scope.md`, `MiniERP_Flow.md` (bản cũ trong `docs/archive/`).
> Schema DB xem `MiniERP_Schema.md`. Tên DocType/field giữ theo ERPNext: https://docs.frappe.io/erpnext

## 1. Ý tưởng & mục tiêu
- Web quản lý kho + bán hàng cho shop/doanh nghiệp nhỏ, mô phỏng lõi **ERPNext/Odoo** (đặt tên, luồng chứng từ, sổ kho) → sau dễ chuyển sang ERPNext/Odoo.
- Mục tiêu: luyện NestJS + tư duy ERP, project chính cho CV.
- Phạm vi: **bản tinh gọn** (~20 khối bảng, 6–8 tuần), giữ 100% lõi ERP, cắt phần tiện ích.

## 2. Stack
- **Backend:** NestJS, TypeScript, Prisma, PostgreSQL
- **Hạ tầng:** Redis (cache, lock), BullMQ (job nền)
- **Auth:** JWT + refresh token, 4 role cố định
- **Frontend:** React (mức đủ dùng)
- **DevOps/Test:** Docker Compose, GitHub Actions, Jest, Supertest

## 3. Cốt lõi ERP (không được tỉa)
| Thành phần | Vì sao |
|---|---|
| `docstatus` 0 Draft → 1 Submitted → 2 Cancelled | Vòng đời chứng từ |
| Submit/Cancel trong **1 transaction** | Chứng từ và sổ kho luôn khớp |
| Cancel = đảo ngược, không xoá | Sổ sách bất biến |
| Naming series (`PO-0001`…) | Truy vết |
| **Stock Ledger Entry + Bin**, giá vốn **Moving Average** | Tồn = tổng sổ |
| Lock Bin + chặn tồn âm | Xử lý đồng thời |
| PO → PR → PINV → (Payment) | Procure to Pay |
| SO → DN → SINV → (Payment) | Order to Cash |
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
| Báo cáo | Prepared Report nền | Query trực tiếp (+ cache Redis) |
| Định giá lại | Repost Item Valuation, cho posting lùi ngày | Không repost; `posting_datetime` = lúc submit, không lùi ngày |

**Bỏ (để sau):** Role Profile, Document Follow, Prepared Report, Amend, Stock Reconciliation, Debit/Credit Note, Update Stock trên Invoice, email/WebSocket, Payment Order/Request, FIFO, GL/kế toán, thuế, đa tiền tệ, serial/batch, Quotation, Material Request, Workflow duyệt, BOM/Work Order.

## 5. Module & flow

### 5.1 Auth
Login JWT + refresh token (lưu hash, revoke được). Guard theo danh sách role của user (`user_role`). Ma trận quyền 4 role: `MiniERP_Roles.md`.

*Đã làm* (`backend/src/modules/auth`):

| Endpoint | Ai gọi | Việc |
|---|---|---|
| `POST /api/auth/login` | public | Email + mật khẩu → access token (JWT HS256, 15 phút) + refresh token (ngẫu nhiên, 7 ngày) + user |
| `POST /api/auth/refresh` | public | Đổi refresh token lấy cặp mới (xoay vòng). Dùng lại token đã xoay → thu hồi mọi phiên của user |
| `POST /api/auth/logout` | public | Thu hồi refresh token |
| `GET /api/auth/me` | đã đăng nhập | User hiện tại + roles |
| `POST /api/auth/change-password` | đã đăng nhập | Đổi mật khẩu, thu hồi mọi phiên |
| `GET/POST /api/users`, `GET/PATCH /api/users/:id` | ADMIN | Xem, tạo, sửa tên / bật-tắt / gán role |
| `PUT /api/users/:id/password` | ADMIN | Đặt lại mật khẩu, thu hồi mọi phiên |

- Mật khẩu băm scrypt (có sẵn trong Node); refresh token chỉ lưu SHA-256. Sai email hay sai mật khẩu đều trả cùng một lỗi 401.
- Tắt user, đổi role, đổi mật khẩu → thu hồi refresh token của user đó. Access token cũ còn hiệu lực tới khi hết 15 phút.
- Luôn còn ít nhất 1 ADMIN đang hoạt động (khoá dòng khi sửa, an toàn khi 2 request song song).
- ADMIN đầu tiên: `npm run prisma:seed` (đọc `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` trong `.env`).
- Rate limit `login` / `refresh` theo IP (`AUTH_RATE_LIMIT`, mặc định 10 lần/phút → 429); helmet; biến môi trường được kiểm tra lúc khởi động (`src/config/env.validation.ts`).

**Swagger (tài liệu + thử API):** chạy `npm run start:dev` rồi mở `http://localhost:3000/api/docs`. Login → copy `access_token` → bấm **Authorize**. OpenAPI JSON ở `/api/docs-json` (dùng sinh client TypeScript cho FE). Tắt khi `NODE_ENV=production` hoặc `SWAGGER_ENABLED=false`.

### 5.2 Document Core (mọi chứng từ)
- Draft: sửa/xoá được, chưa tác động gì. Submit: khoá + chạy nghiệp vụ trong 1 transaction. Cancel: đảo ngược tác động.
- Không cho cancel nếu chứng từ sau còn link (vd. PR đã có PINV, DN đã có return).
- Naming series: `PO- PR- PINV- SO- DN- SINV- PE- STE-` (lock dòng `naming_series` khi cấp số).
- "Create from": copy dòng hàng + giữ link dòng nguồn.

### 5.3 Master Data
Item (`item_code`, group, uom, `is_stock_item`, `min_qty`, giá chuẩn), Item Group, UOM, Warehouse, Customer, Supplier. Đã có giao dịch → chỉ `disabled`, không xoá.

*Đã làm* (`backend/src/modules/master`): CRUD `/api/item-groups`, `/api/uoms`, `/api/warehouses`, `/api/items`, `/api/customers`, `/api/suppliers`, `/api/modes-of-payment` (GET danh sách có `page`, `page_size`, `q` tìm kiếm, `disabled`; GET/PATCH/DELETE theo id).
- Đọc: mọi user đã đăng nhập. Ghi theo `MiniERP_Roles.md`: Item/Item Group/UOM/Warehouse → STOCK; Customer → SALES; Supplier → PURCHASE; Mode of Payment → chỉ ADMIN.
- Xoá chỉ được khi chưa được dùng ở đâu (FK RESTRICT) → 409 kèm gợi ý disable. Trùng tên/mã → 409.
- Item: `item_code` không sửa được; đã có sổ kho thì không đổi `uom_id` / `is_stock_item` (giống ERPNext). Số tiền/số lượng nhận số hoặc chuỗi, trả về dạng chuỗi.
- Seed thêm Mode of Payment `Cash`, `Bank Transfer`.
- Test: `backend/test/master.e2e-spec.ts` (phân quyền từng role, CRUD, validate, chặn xoá/sửa). Swagger có schema request/response đầy đủ.

### 5.4 Stock
- Chỉ **PR, DN, Stock Entry** làm đổi tồn.
- Submit: lock `bin` (`SELECT … FOR UPDATE`) → chặn tồn âm khi xuất → tính Moving Average → ghi SLE (`actual_qty ±`, `valuation_rate`, `voucher_*`) → cập nhật Bin.
- Cancel: SLE gốc `is_cancelled = true` + ghi SLE đảo ngược + cập nhật Bin, **cùng transaction** với `docstatus = 2`.
- Stock Entry: Material Receipt (→ t_warehouse), Material Issue (s_warehouse →), Material Transfer (s → t).

*Đã làm* (`backend/src/modules/stock`, `backend/src/common/document`):
- Document core: `nextDocName()` cấp số nguyên tử, `lockDoc()` khoá header, `assertDocStatus()`.
- `StockLedgerService.post/cancel` (PR, DN sẽ dùng lại): lock Bin theo thứ tự cố định, Moving Average (`valuation.ts`, hàm thuần có unit test), chặn tồn âm kèm thông báo item/kho, cancel đánh dấu SLE gốc rồi ghi SLE đảo ngược.
- Stock Entry (`/api/stock-entries`, ADMIN/STOCK): tạo/sửa (PUT thay toàn bộ)/xoá Draft, `POST /:id/submit`, `POST /:id/cancel`. Receipt bỏ trống giá → giá mua chuẩn; Issue/Transfer ghi lại giá vốn thực tế vào `basic_rate` khi submit; Transfer nhập kho đích đúng giá vừa xuất. Kiểm tra lại item/kho lúc submit (có thể đã bị disable).
- Báo cáo: `GET /api/stock/balance` (mọi role), `GET /api/stock/ledger` (ADMIN, STOCK; ẩn SLE đã huỷ; lọc item/kho/chứng từ/ngày).
- Đã chạy thử trên server thật (DB test): giá bình quân, xuất vượt tồn, 2 lệnh xuất song song, huỷ, bất biến Bin = Σ SLE.
- Test: `valuation.spec.ts`, `stock-entry.rules.spec.ts` (unit) và `backend/test/stock.e2e-spec.ts` (vòng đời, giá vốn, tồn âm, đồng thời, chống deadlock, cancel, báo cáo, phân quyền).
- Thông báo `STOCK_LOW` sau submit/cancel: xem 5.8.

### 5.5 Buying – Procure to Pay
```
PO ──► PR (kho +) ──► PINV (phải trả +) ──► PE Pay (phải trả −)
        ↺ PR return (kho −)
```
| Chứng từ | Kho | Tiền |
|---|---|---|
| Purchase Order | – | – (cam kết) |
| Purchase Receipt | Nhập | – |
| Purchase Invoice | – | `outstanding_amount` phải trả |
| Payment Entry (Pay) | – | Giảm phải trả |

- PO: `per_received`, `per_billed` đủ 100% → Completed.
- Purchase Return: PR `is_return`, `return_against`, qty âm, giá theo PR gốc; không trả quá số đã nhận (`returned_qty`).

*Đã làm* (`backend/src/modules/buying`, dùng chung `src/common/document/{status,masters}.ts`):
- `/api/purchase-orders`: Draft CRUD, `submit`, `cancel` (chặn nếu còn PR/PINV submitted), `close` / `reopen`.
- `/api/purchase-receipts`: Draft CRUD, `from-purchase-order/:poId` (dòng = phần chưa nhận), `submit` (nhập kho qua StockLedgerService, cộng `received_qty` dòng PO, chặn nhận vượt / khác NCC / PO đã đóng), `cancel` (chặn nếu còn PINV hoặc phiếu trả submitted), `:id/make-return` (phiếu trả qty âm, giá & kho theo dòng gốc; submit xuất kho theo giá gốc, trừ `received_qty`, cộng `returned_qty`; huỷ phiếu trả bị chặn nếu đã nhận bù).
- `/api/purchase-invoices`: Draft CRUD, `from-purchase-receipt/:prId` (dòng giữ link PR + PO), `submit` (`outstanding_amount` = `grand_total`, cộng `billed_qty` dòng PR/PO, status Unpaid/Overdue), `cancel` (chặn nếu có phiếu chi).
- Quyền: ghi = ADMIN, PURCHASE; STOCK chỉ xem PO, PR; SALES không vào.
- Status / per_* tính bằng hàm thuần có unit test (`status.spec.ts`). Item dịch vụ (`is_stock_item = false`) không ghi sổ kho.
- Test: `backend/test/buying.e2e-spec.ts` (28 bài: PO, PR từng phần / vượt / sai NCC / PO đóng, PINV, chặn cancel ngược chiều, trả hàng theo giá gốc, nhận bù, 2 PR song song, bất biến Bin = Σ SLE).

### 5.6 Selling – Order to Cash
```
SO ──► DN (kho −) ──► SINV (phải thu +) ──► PE Receive (phải thu −)
        ↺ DN return (kho +)
```
| Chứng từ | Kho | Tiền |
|---|---|---|
| Sales Order | – | – (xác nhận đơn) |
| Delivery Note | Xuất (chặn tồn âm) | – |
| Sales Invoice | – | Doanh thu + `outstanding_amount` phải thu |
| Payment Entry (Receive) | – | Giảm phải thu |

- SO: `per_delivered`, `per_billed` đủ → Completed. Luôn đi qua DN.
- Sales Return: DN `is_return`, `return_against`, qty âm → nhập lại kho với giá vốn lúc xuất.

*Đã làm* (`backend/src/modules/selling`, cùng khung với Buying):
- `/api/sales-orders`: Draft CRUD (giá mặc định = giá bán chuẩn), `submit`, `cancel` (chặn nếu còn DN/SINV submitted), `close` / `reopen`.
- `/api/delivery-notes`: Draft CRUD, `from-sales-order/:soId`, `submit` (xuất kho theo giá vốn bình quân, chặn âm kho, cộng `delivered_qty` dòng SO; chặn giao vượt / khác khách / SO đã đóng), `cancel`, `:id/make-return` (phiếu khách trả qty âm; submit **nhập lại kho theo giá vốn lúc xuất** lấy từ SLE xuất gốc, trừ `delivered_qty`, cộng `returned_qty`; huỷ phiếu trả bị chặn nếu đã giao bù).
- `/api/sales-invoices`: Draft CRUD, `from-delivery-note/:dnId` (dòng giữ link DN + SO), `submit` (doanh thu, `outstanding_amount`, Unpaid/Overdue), `cancel` (chặn nếu có phiếu thu).
- Quyền: ghi = ADMIN, SALES; STOCK chỉ xem SO, DN; PURCHASE không vào.
- Test: `backend/test/selling.e2e-spec.ts` (23 bài: SO, DN từng phần / vượt / thiếu tồn / sai khách / SO đóng, SINV, chặn cancel ngược chiều, khách trả hàng theo giá vốn lúc xuất, giao bù, 2 DN tranh tồn kho, bất biến).

### 5.7 Payment
- `payment_type` Receive / Pay, 1 phiếu ↔ 1 hoá đơn, `paid_amount ≤ outstanding_amount`.
- Submit → giảm `outstanding_amount` → Unpaid → Partly Paid → Paid. Cancel → cộng lại.
- Khi chưa làm Payment: invoice dừng ở Unpaid/Overdue, vòng lõi vẫn chạy trọn.

*Đã làm* (`backend/src/modules/payment`):
- `/api/payment-entries`: Draft CRUD, `submit`, `cancel`. Client chỉ gửi hoá đơn (`reference_doctype`, `reference_id`), `mode_of_payment_id`, `paid_amount` (bỏ trống = trả hết), `reference_no`; **`payment_type`, `party_type`, `party_id` suy từ hoá đơn** nên không thể lệch nhau.
- Submit: lock phiếu → lock hoá đơn → kiểm tra lại `paid_amount ≤ outstanding_amount` (2 phiếu song song chỉ 1 qua) → trừ outstanding, status Partly Paid / Paid (quá hạn còn nợ vẫn Overdue). Cancel cộng lại. Hoá đơn có phiếu submitted thì không cancel được.
- Quyền: phiếu thu (Receive) = ADMIN, SALES; phiếu chi (Pay) = ADMIN, PURCHASE — danh sách chỉ hiện loại phiếu mình có quyền.
- Test: `backend/test/payment.e2e-spec.ts` (14 bài, gồm 1 bài trọn vòng PO → PR → PINV → phiếu chi và SO → DN → SINV → phiếu thu).

### 5.8 Background Jobs & Notification
- BullMQ: sau khi Bin đổi, tồn < `min_qty` → notification `STOCK_LOW`; hằng ngày đánh dấu invoice Overdue.
- Event phát **sau commit**; notification in-app lưu bảng, frontend polling.

*Đã làm* (`backend/src/common/jobs`, `backend/src/modules/notification`):
- `JobsService`: có `REDIS_URL` → BullMQ (retry 3 lần, backoff, lịch cron theo `APP_TIMEZONE`); không có → chạy handler ngay sau commit (dev không cần Redis, e2e xác định). Job lỗi chỉ ghi log, không làm hỏng request.
- `stock.check-low`: sau submit/cancel Stock Entry, PR, DN → Bin nào tồn < `min_qty` thì báo `STOCK_LOW` cho STOCK + ADMIN. Không spam: còn thông báo chưa đọc cho cùng Bin thì không tạo thêm.
- `invoice.refresh-overdue`: 00:05 hằng ngày (cần Redis) hoặc `POST /api/accounts/refresh-overdue` → đánh Overdue + báo `INVOICE_OVERDUE` (hoá đơn bán → SALES, mua → PURCHASE, kèm ADMIN).
- `/api/notifications` (mọi user, chỉ của mình): danh sách + `unread_count`, `POST /:id/read`, `POST /read-all`.
- Test: `backend/test/notification.e2e-spec.ts` (8 bài, chế độ inline) + `backend/test/jobs-redis.e2e-spec.ts` (BullMQ + Redis thật: lịch 00:05 giờ VN, worker tạo STOCK_LOW) — chạy trong CI có Redis service, bỏ qua khi máy không có Redis.

### 5.9 Reports (PostgreSQL Views)
Stock Balance (Bin), Stock Ledger (SLE), Sales/Purchase Register, Accounts Receivable/Payable (tuổi nợ 0–30, 31–60, >60).

*Đã làm:* `GET /api/accounts/receivable` (ADMIN, SALES), `GET /api/accounts/payable` (ADMIN, PURCHASE) — còn nợ theo đối tác, nhóm 0–30 / 31–60 / >60 ngày tính từ hạn thanh toán (không có hạn thì từ ngày hoá đơn; hàm thuần `aging.ts` có unit test). `POST /api/accounts/refresh-overdue` (ADMIN) đánh dấu Overdue — sẽ do BullMQ chạy hằng ngày (5.8). Hiện là query trực tiếp; chuyển sang PostgreSQL View khi làm báo cáo cho Power BI.
- User chỉ đọc cho BI: `npm run db:bi-user` — chỉ SELECT trên view `v_*` (đã kiểm: đọc bảng `user`, `bin` hay ghi đều bị từ chối).
- **PostgreSQL View** (migration `report_views`): `v_sales_register`, `v_purchase_register`, `v_stock_balance` (kèm `below_min_qty`), `v_stock_ledger` (đã ẩn bút toán huỷ), `v_accounts_receivable`, `v_accounts_payable` (kèm `age_days` theo giờ VN) — cho Power BI đọc thẳng bằng user read-only.
- `GET /api/reports/sales-register` (ADMIN, SALES), `GET /api/reports/purchase-register` (ADMIN, PURCHASE): đọc view, lọc ngày / đối tác / status / tìm kiếm, phân trang, kèm tổng tiền / đã trả / còn nợ của toàn bộ kết quả. Test: `backend/test/report.e2e-spec.ts`.
- Chưa làm (cố ý): cache Redis cho báo cáo — dữ liệu còn nhỏ, query đủ nhanh; cache cần cơ chế xoá khi chứng từ thay đổi.

## 6. Flow tổng
```
Master Data (+ Stock Entry Receipt làm tồn đầu kỳ)
 ├─ PO → PR (kho +) → PINV (phải trả +) → [PE Pay]
 │        ↺ PR return (kho −)
 ├─ SO → DN (kho −) → SINV (phải thu +) → [PE Receive]
 │        ↺ DN return (kho +)
 ├─ Stock Entry: Receipt / Issue / Transfer
 └─ Event → Jobs / Notification → Reports
```

## 7. Lộ trình
| Tuần | Việc |
|---|---|
| 1 | Auth + Master Data + Document Core |
| 2–3 | Stock (SLE, Bin, Moving Average) + Stock Entry |
| 4 | Buying: PO → PR → PINV + Purchase Return |
| 5 | Selling: SO → DN → SINV + Sales Return |
| 6 | Payment + trạng thái hoá đơn *(có thể lùi)* |
| 7 | BullMQ + Notification + báo cáo |
| 8 | Test (giá vốn, submit/cancel), CI, deploy, README |

*Tuần 8 đã làm:* `docker-compose.yml` (Postgres + Redis + backend, tự chạy migration), `backend/Dockerfile` nhiều tầng, GitHub Actions `.github/workflows/ci.yml` (lint, build, unit, e2e với Postgres service; build frontend), `README.md`, seed demo (`npm run seed:demo`). Docker chưa chạy thử trên máy dev (Docker daemon tắt) — CI là nơi kiểm đầu tiên.

## 8. Chừa đường mở rộng
- Query qua repository/service → sau thêm filter `company_id` (SaaS) 1 chỗ; request context gom 1 chỗ.
- Báo cáo là View tên rõ → Power BI đọc thẳng (user read-only).
- UUID khoá chính, thời gian UTC.
- Đối chiếu source: `erpnext/stock/stock_ledger.py`, `erpnext/stock/doctype/bin`; Odoo: `stock.move`, `stock.quant`.

## 9. Quyết định đã chốt
| # | Quyết định | Theo ERPNext |
|---|---|---|
| 1 | Cấp `name` (naming series) ngay khi tạo Draft; xoá Draft thì số bị nhảy, không tái dùng | Có (autoname khi insert) |
| 2 | Không repost, không posting lùi ngày (xem bảng mục 4) | Không — đơn giản hoá có chủ đích |
| 3 | Dòng PO/SO: `received_qty`/`delivered_qty` là số **ròng** (return trừ), `returned_qty` là tổng đã trả. Return cộng `returned_qty` cả dòng PR/DN gốc lẫn dòng PO/SO → `per_*`, status tính lại; không đụng hoá đơn | Có |
| 4 | Prisma giữ tên bảng/field snake_case như schema; tiền `Decimal(18,2)`, qty `Decimal(18,3)`, rate/valuation `Decimal(18,6)`, `per_*` `Decimal(5,2)` | Có (fieldname snake_case) |
| 5 | Status là enum riêng theo nhóm, lưu dạng dẫn xuất, khớp `docstatus` (CHECK): PO `Draft / To Receive and Bill / To Bill / To Receive / Completed / Closed / Cancelled` (SO: `To Deliver and Bill / To Bill / To Deliver`); PR/DN `Draft / To Bill / Completed / Return / Return Issued / Cancelled`; invoice `Draft / Unpaid / Partly Paid / Paid / Overdue / Cancelled` | Có |
| 6 | `STOCK_LOW` gửi cho user role STOCK và ADMIN | Gần đúng (ERPNext gửi Stock Manager) |
| 7 | Trả hàng để hoàn tiền/không giao tiếp → **Close** PO/SO bằng tay. Tiền hoàn cần Credit/Debit Note (ngoài phạm vi), hoá đơn giữ nguyên công nợ | Có (Close); Credit Note để sau |
| 8 | `posting_date` không nhận từ client: Draft = ngày tạo/sửa, **submit đặt lại = ngày submit**; "hôm nay" tính theo giờ doanh nghiệp (`APP_TIMEZONE`, mặc định Asia/Ho_Chi_Minh), lọc báo cáo theo ngày cũng theo múi giờ này | Gần đúng (ERPNext mặc định lấy giờ submit, cho sửa nếu bật "Edit Posting Date") |
| 9 | API trả và nhận đúng chữ ERPNext cho loại/trạng thái ("Material Receipt", "To Bill"…), không trả mã kiểu `MATERIAL_RECEIPT` | Có |

## 10. Tham khảo
PO/PR/PINV/Return: docs.frappe.io/erpnext/{purchase-order, purchase-receipt, purchase-invoice, purchase-return} ·
SO/DN/SINV/Return: {sales-order, delivery-note, sales-invoice, sales-return} ·
{payment-entry, stock-entry, stock-ledger-entries-of-cancelled-vouchers}

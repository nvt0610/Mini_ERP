# Mini ERP – Danh sách trang Frontend

> Đặc tả trang FE: mỗi trang có route, quyền, nội dung, API, tình huống phải xử lý. Cập nhật: 2026-12-05.
> Đối chiếu từ: [MiniERP_Overview.md](MiniERP_Overview.md) (nghiệp vụ) · [MiniERP_Roles.md](MiniERP_Roles.md) (quyền — nguồn sự thật) · code thật `backend/src/modules/*` (controller + DTO) · Swagger `/api/docs`.
> Quy ước code FE: skill `erp-frontend-conventions`; màn chứng từ: skill `erp-document-ui`; API thiếu: skill `erp-api-for-frontend` + [todo/todo.md](todo/todo.md).

Ký hiệu quyền: **A** ADMIN · **K** STOCK (kho) · **B** SALES (bán) · **M** PURCHASE (mua). "Xem" = chỉ đọc, "Ghi" = tạo/sửa/xoá Draft + Submit/Cancel. ADMIN luôn có mọi quyền. Mọi API có tiền tố `/api`.

---

## 1. Sơ đồ trang & menu

| Nhóm menu | Trang | Route | Ai thấy menu |
|---|---|---|---|
| — | Đăng nhập | `/login` | khách |
| — | Trang chủ (Dashboard) | `/` | tất cả |
| — | Thông báo | `/notifications` | tất cả |
| — | Tài khoản của tôi | `/account` | tất cả |
| **Mua hàng** | Đơn mua hàng (PO) | `/purchase-orders` | A, M, K (xem) |
| | Phiếu nhập hàng (PR) + phiếu trả NCC | `/purchase-receipts` | A, M, K (xem) |
| | Hoá đơn mua (PINV) | `/purchase-invoices` | A, M |
| **Bán hàng** | Đơn bán hàng (SO) | `/sales-orders` | A, B, K (xem) |
| | Phiếu xuất/giao hàng (DN) + phiếu khách trả | `/delivery-notes` | A, B, K (xem) |
| | Hoá đơn bán (SINV) | `/sales-invoices` | A, B |
| **Thu chi** | Phiếu thu / phiếu chi (PE) | `/payment-entries` | A, B, M |
| | Công nợ phải thu | `/accounts/receivable` | A, B |
| | Công nợ phải trả | `/accounts/payable` | A, M |
| **Kho** | Tồn kho | `/stock/balance` | tất cả |
| | Sổ kho | `/stock/ledger` | A, K |
| | Phiếu kho (nhập/xuất/chuyển) | `/stock-entries` | A, K |
| **Báo cáo** | Sổ bán hàng (Sales Register) | `/reports/sales-register` | A, B |
| | Sổ mua hàng (Purchase Register) | `/reports/purchase-register` | A, M |
| **Danh mục** | Mặt hàng | `/items` | tất cả (ghi: A, K) |
| | Nhóm hàng | `/item-groups` | tất cả (ghi: A, K) |
| | Đơn vị tính | `/uoms` | tất cả (ghi: A, K) |
| | Kho | `/warehouses` | tất cả (ghi: A, K) |
| | Khách hàng | `/customers` | tất cả (ghi: A, B) |
| | Nhà cung cấp | `/suppliers` | tất cả (ghi: A, M) |
| | Phương thức thanh toán | `/modes-of-payment` | tất cả (ghi: A) |
| **Quản trị** | Người dùng | `/admin/users` | A |
| | Kiểm tra toàn vẹn dữ liệu | `/admin/integrity` | A |
| — | Lỗi: 403 / 404 / lỗi chung | `/403`, `*` | — |

Tổng: **27 trang chính** (đếm trang danh sách; trang tạo/chi tiết của cùng một loại tính chung) + 3 trang lỗi.

Menu chỉ hiện nhóm có ít nhất một trang user được xem. Nhóm rỗng thì ẩn cả nhóm. Route gõ tay mà thiếu quyền → `/403` (không gọi API).

---

## 2. Thành phần dùng chung (làm trước, mọi trang dùng)

| Thành phần | Việc |
|---|---|
| `AppLayout` | Sidebar menu theo role, header: chuông thông báo (badge `unread_count`), menu tài khoản (tên, role, đổi mật khẩu, đăng xuất), breadcrumb |
| `RequireAuth` / `RequireRole` | Chặn route chưa đăng nhập / thiếu quyền |
| `DataTable` | Bảng phân trang **server** (`page`, `page_size` ≤ 100), filter trên URL, skeleton, trạng thái rỗng, lỗi + thử lại |
| `MasterCrudPage` | Danh sách + dialog tạo/sửa + xoá cho danh mục (dùng cho 7 trang danh mục) |
| `DocList`, `DocPage`, `DocToolbar`, `ItemsTable`, `StatusBadge` | Bộ màn chứng từ (skill `erp-document-ui`) cho 8 loại chứng từ |
| `LinkSelect` | Chọn item / kho / khách / NCC / phương thức / hoá đơn: tìm theo `q`, debounce, chỉ hiện bản ghi `disabled=false`, vẫn hiện đúng tên bản ghi đã tắt khi xem chứng từ cũ |
| `Money`, `Qty`, `DateText` | Hiển thị chuỗi Decimal và ngày theo giờ VN |
| `ConfirmDialog` | Xác nhận Submit / Cancel / Xoá / Close, nói rõ tác động |
| `ErrorAlert` | Hiện đủ lỗi 400 dạng mảng; 409 hiện message + refetch |
| `NotificationPoller` | Gọi `GET /notifications?is_read=false&page_size=1` mỗi 60 giây (và khi tab được focus lại) để cập nhật badge |

---

## 3. Chi tiết từng trang

### 3.1 Chung

#### P01 — Đăng nhập `/login`
- **Quyền:** công khai. Đã đăng nhập → về `/` (hoặc `next`).
- **Nội dung:** email, mật khẩu, nút đăng nhập. Chế độ demo (`VITE_DEMO_MODE=true`): hiện bảng tài khoản demo mỗi role + nút điền nhanh (phục vụ link CV).
- **API:** `POST /auth/login` → `GET /auth/me`.
- **Tình huống:** 401 (sai email hoặc mật khẩu — cùng một thông báo, user bị khoá cũng 401); 429 (quá số lần/phút — "thử lại sau"); quay về `next` sau khi đăng nhập.

#### P02 — Trang chủ / Dashboard `/`
- **Quyền:** tất cả; mỗi khối chỉ hiện nếu có quyền.
- **Nội dung:**
  - Lời chào + role.
  - Khối "Việc cần làm": số chứng từ Draft của từng loại user được ghi (bấm → danh sách lọc `docstatus=0`).
  - Khối "Chờ xử lý": PO chờ nhận, SO chờ giao, PR/DN chờ lập hoá đơn (lọc `status`).
  - Khối công nợ (B: phải thu, M: phải trả): tổng còn nợ, phần quá hạn > 60 ngày.
  - Khối tồn kho thấp (mọi role — tồn kho ai cũng xem được).
  - Phím tắt "Tạo mới" theo quyền.
- **API hiện có:** list các chứng từ `?docstatus=0&page_size=1` (lấy `total`), `?status=…&page_size=1`; `GET /accounts/receivable|payable` (`total`); `GET /notifications` (`unread_count`).
  - Tồn thấp: `GET /stock/balance?below_min=true&page_size=5` (`total` + 5 dòng).
- **Chưa có (tuỳ chọn):** `GET /reports/dashboard` gộp 1 lần gọi — trước khi có, gọi các API trên song song.

#### P03 — Thông báo `/notifications`
- **Quyền:** tất cả (chỉ thấy thông báo của mình).
- **Nội dung:** tab Chưa đọc / Tất cả, lọc `kind` (Tồn thấp, Hoá đơn quá hạn, Lệch dữ liệu), nút "Đánh dấu đã đọc hết"; bấm 1 dòng → đánh dấu đọc + điều hướng:
  - `ref_doctype = Sales Invoice | Purchase Invoice` → trang hoá đơn `ref_id`.
  - `Integrity` → `/admin/integrity`.
  - `Bin` (tồn thấp) → `/stock/balance?bin_id=<ref_id>` (đúng dòng item × kho).
- **API:** `GET /notifications` (`is_read`, `kind`, phân trang), `POST /notifications/:id/read`, `POST /notifications/read-all`.
- **Dropdown ở chuông** (trong layout): 5 thông báo mới nhất + link "Xem tất cả".

#### P04 — Tài khoản của tôi `/account`
- **Quyền:** tất cả.
- **Nội dung:** họ tên, email, role (chỉ đọc); form đổi mật khẩu (mật khẩu hiện tại, mới, nhập lại).
- **API:** `GET /auth/me`, `POST /auth/change-password` (204).
- **Tình huống:** đổi mật khẩu thành công → backend **thu hồi mọi phiên** → FE xoá token, báo "Đăng nhập lại bằng mật khẩu mới", về `/login`. Sai mật khẩu hiện tại → hiện lỗi. Không có API tự sửa họ tên (ADMIN sửa ở P26).

### 3.2 Mua hàng (Procure to Pay)

Mọi trang chứng từ có 3 màn: **danh sách** `/<doc>`, **tạo** `/<doc>/new`, **chi tiết/sửa** `/<doc>/:id` (Draft = form sửa, Submitted/Cancelled = chỉ đọc). Nút theo trạng thái: bảng ở skill `erp-document-ui` mục 3–4.

#### P05 — Đơn mua hàng (PO) `/purchase-orders`
- **Quyền:** Ghi: A, M · Xem: K.
- **Danh sách:** số, NCC, ngày, ngày dự kiến nhận, tổng, % đã nhận, % đã lập HĐ, status. Lọc: `q`, `supplier_id`, `docstatus`, `status`.
- **Form:** NCC, `schedule_date`, dòng: item, kho nhận, qty, đơn giá (mặc định `standard_buying_rate`).
- **Chi tiết đã submit:** cột `received_qty`, `billed_qty`, `returned_qty` từng dòng; thanh `per_received`, `per_billed`.
- **Nút:** Lưu, Xoá, Submit, Cancel, **Đóng / Mở lại**, **Tạo phiếu nhập**.
- **API:** `GET/POST /purchase-orders`, `GET/PUT/DELETE /purchase-orders/:id`, `POST …/:id/submit|cancel|close|reopen`, `POST /purchase-receipts/from-purchase-order/:poId`.
- **Tình huống:**
  - Tạo phiếu nhập khi đã nhận đủ → 409 "PO đã nhận đủ hàng".
  - PO Closed → không tạo phiếu nhập được.
  - Cancel khi đã có PR → 409 (message nêu chứng từ chặn).
  - Close khi Completed → 409.

#### P06 — Phiếu nhập hàng (PR) `/purchase-receipts`
- **Quyền:** Ghi: A, M · Xem: K.
- **Danh sách:** 2 tab **Phiếu nhập** (`is_return=false`) / **Phiếu trả NCC** (`is_return=true`). Cột: số, NCC, ngày, tổng, % đã lập HĐ, % đã trả, status, phiếu gốc (tab trả).
- **Form:** NCC, dòng: item, kho, qty, đơn giá. Tạo trực tiếp (không từ PO) được; dòng từ PO giữ `purchase_order_item_id` → khoá item.
- **Nút:** Lưu, Xoá, Submit (nhập kho), Cancel, **Tạo hoá đơn mua**, **Trả hàng**.
- **Dialog Trả hàng:** liệt kê dòng gốc với số còn trả được, nhập qty trả từng dòng (bỏ trống tất cả = trả hết) → tạo phiếu trả Draft → mở form phiếu trả.
- **API:** `GET/POST /purchase-receipts`, `GET/PUT/DELETE /:id`, `POST /:id/submit|cancel`, `POST /:id/make-return` (`items?: {return_against_item_id, qty}[]`), `POST /purchase-invoices/from-purchase-receipt/:prId`.
- **Tình huống:**
  - Nhận vượt số đặt trên PO, khác NCC với PO, PO đã đóng → 400/409 khi submit.
  - Trả hàng khi đã trả hết → 409 "Phiếu nhập đã trả hết".
  - Submit phiếu trả mà kho không đủ tồn → 400 nêu rõ item/kho.
  - Cancel phiếu trả khi đã nhận bù → 409.
  - Cancel PR khi đã có PINV hoặc phiếu trả → 409.

#### P07 — Hoá đơn mua (PINV) `/purchase-invoices`
- **Quyền:** A, M (K không xem).
- **Danh sách:** số, NCC, ngày, hạn thanh toán, tổng, **còn nợ**, status. Lọc: `q`, `supplier_id`, `docstatus`, `status`.
- **Form:** NCC, `due_date`, dòng: item, qty, đơn giá. Tạo từ PR (giữ link) hoặc tạo trực tiếp.
- **Chi tiết:** `outstanding_amount` nổi bật; khối **Thanh toán** = danh sách phiếu chi của hoá đơn.
- **Nút:** Lưu, Xoá, Submit, Cancel, **Tạo phiếu chi** (khi Unpaid / Partly Paid / Overdue).
- **API:** CRUD `/purchase-invoices`, `/:id/submit|cancel`, `GET /payment-entries?reference_id=:id`.
- **Tình huống:**
  - Lập HĐ vượt số đã nhận → 400.
  - Cancel khi đã có phiếu chi submitted → 409.
  - Overdue chỉ do job/ADMIN cập nhật, FE không tự tính.

### 3.3 Bán hàng (Order to Cash)

#### P08 — Đơn bán hàng (SO) `/sales-orders`
- **Quyền:** Ghi: A, B · Xem: K.
- Như P05, đổi: khách hàng, `delivery_date`, đơn giá mặc định `standard_selling_rate`, % đã giao (`per_delivered`). Nút **Tạo phiếu xuất**. Cột tồn hiện có (từ `/stock/balance`) cạnh dòng để người bán biết còn hàng.
- **API:** CRUD `/sales-orders`, `/:id/submit|cancel|close|reopen`, `POST /delivery-notes/from-sales-order/:soId`.

#### P09 — Phiếu xuất / giao hàng (DN) `/delivery-notes`
- **Quyền:** Ghi: A, B · Xem: K.
- Như P06, đổi: khách; 2 tab **Phiếu xuất** / **Khách trả hàng**. Cạnh ô qty hiện tồn tại kho đã chọn, cảnh báo nếu vượt.
- **Nút:** Lưu, Xoá, Submit (xuất kho, theo giá vốn bình quân), Cancel, **Tạo hoá đơn bán**, **Khách trả hàng**.
- **API:** CRUD `/delivery-notes`, `/:id/submit|cancel`, `/:id/make-return`, `POST /sales-invoices/from-delivery-note/:dnId`.
- **Tình huống:** xuất âm kho → 400 nêu item/kho; giao vượt SO → 400; khách trả nhập lại theo giá vốn lúc xuất (hiện thông tin, không cho sửa giá).

#### P10 — Hoá đơn bán (SINV) `/sales-invoices`
- **Quyền:** A, B.
- Như P07, đổi: khách, nút **Tạo phiếu thu**.
- **API:** CRUD `/sales-invoices`, `/:id/submit|cancel`, `POST /sales-invoices/from-delivery-note/:dnId`.

### 3.4 Thu chi & công nợ

#### P11 — Phiếu thu / chi (PE) `/payment-entries`
- **Quyền:** Phiếu thu (`Receive`): A, B · Phiếu chi (`Pay`): A, M. Danh sách backend tự lọc theo loại user được xem.
- **Danh sách:** số, loại (Thu/Chi), đối tác, hoá đơn, phương thức, số tiền, ngày, docstatus. Lọc: `q`, `payment_type`, `party_id`, `reference_id`, `docstatus`. Tab Thu / Chi chỉ hiện tab user có quyền.
- **Form:** chọn loại hoá đơn (`reference_doctype`: Sales Invoice / Purchase Invoice — chỉ loại có quyền) → chọn hoá đơn còn nợ → hiện đối tác + còn nợ (chỉ đọc) → phương thức → số tiền (trống = trả hết; gợi ý = còn nợ) → số tham chiếu (`reference_no`). Mở từ nút trên hoá đơn thì điền sẵn hoá đơn.
- **Nút:** Lưu, Xoá, Submit, Cancel.
- **API:** CRUD `/payment-entries`, `/:id/submit|cancel`; chọn hoá đơn: `GET /sales-invoices|purchase-invoices?docstatus=1&status=…`.
- **Tình huống:**
  - Trả vượt số còn nợ (kể cả 2 phiếu cùng lúc) → 400 khi submit.
  - Hoá đơn chưa submit/đã huỷ → 400.
  - Cancel phiếu → hoá đơn được cộng lại nợ (refetch hoá đơn).
- **Chọn hoá đơn còn nợ:** `GET /sales-invoices|purchase-invoices?outstanding=true&q=…`.

#### P12 — Công nợ phải thu `/accounts/receivable`
- **Quyền:** A, B.
- **Nội dung:** bảng theo khách: số hoá đơn, tổng còn nợ, 0–30 / 31–60 / >60 ngày, tuổi nợ lâu nhất; dòng tổng; mốc tính (`as_of`). Lọc theo khách. Bấm 1 khách → danh sách SINV của khách đó đang còn nợ (P10 lọc `customer_id` + status), có nút Thu tiền từng hoá đơn.
- **API:** `GET /accounts/receivable?party_id=`.
- **ADMIN:** nút "Cập nhật quá hạn ngay" → `POST /accounts/refresh-overdue` (trả số hoá đơn vừa chuyển Overdue).

#### P13 — Công nợ phải trả `/accounts/payable`
- Như P12, cho NCC, quyền A, M. API `GET /accounts/payable`.

### 3.5 Kho

#### P14 — Tồn kho `/stock/balance`
- **Quyền:** tất cả.
- **Nội dung:** item, kho, tồn thực tế, giá vốn bình quân, giá trị tồn, cập nhật lúc. Lọc: `q` (mã/tên item), `item_id`, `warehouse_id`, `in_stock`. Tổng giá trị tồn của trang. Bấm dòng → Sổ kho lọc item + kho (chỉ A, K).
- **Tồn thấp:** mỗi dòng có `min_qty`, `below_min_qty` → tô đỏ; bộ lọc "Dưới mức tối thiểu" = `below_min=true`; mở từ thông báo = `bin_id`.

#### P15 — Sổ kho `/stock/ledger`
- **Quyền:** A, K.
- **Nội dung:** thời điểm, item, kho, loại chứng từ, số chứng từ (link mở chứng từ), số lượng +/−, tồn sau, giá nhập, giá vốn, chênh lệch giá trị. Lọc: item, kho, `voucher_type`, `voucher_id`, `from_date`, `to_date` (ngày VN). Bút toán đã huỷ đã được ẩn sẵn.
- **API:** `GET /stock/ledger`.

#### P16 — Phiếu kho (Stock Entry) `/stock-entries`
- **Quyền:** A, K.
- **Danh sách:** số, loại (Nhập / Xuất / Chuyển), ngày, docstatus. Lọc: `q`, `docstatus`, `stock_entry_type`.
- **Form:** chọn loại trước → dòng: item (chỉ hàng tồn kho), kho xuất (`s_warehouse_id` — Xuất, Chuyển), kho nhập (`t_warehouse_id` — Nhập, Chuyển), qty, `basic_rate` (chỉ Nhập; trống = giá mua chuẩn). Gợi ý dùng "Nhập" để khai **tồn đầu kỳ**.
- **Nút:** Lưu, Xoá, Submit, Cancel.
- **API:** CRUD `/stock-entries`, `/:id/submit|cancel`.
- **Tình huống:** thiếu kho theo loại → 400; xuất/chuyển âm kho → 400; cancel phiếu nhập khi hàng đã xuất đi → 400 (âm kho).

### 3.6 Báo cáo

#### P17 — Sổ bán hàng `/reports/sales-register`
- **Quyền:** A, B.
- **Nội dung:** bảng hoá đơn bán: số, ngày, hạn, khách, số dòng, tổng, đã trả, còn nợ, status; **dòng tổng toàn bộ kết quả lọc** (`totals`). Lọc: `from_date`, `to_date`, khách (`party_id`), `status`, `q`. Mặc định tháng này. Nút "Xuất CSV" (tuỳ chọn, xuất phía FE theo bộ lọc, gọi lần lượt các trang).
- **API:** `GET /reports/sales-register`.

#### P18 — Sổ mua hàng `/reports/purchase-register`
- Như P17, quyền A, M, API `GET /reports/purchase-register`.

### 3.7 Danh mục (dùng `MasterCrudPage`)

Chung: bảng + tìm `q` + lọc "Đang dùng / Đã tắt / Tất cả" (`disabled`), dialog tạo/sửa, xoá có xác nhận. Người chỉ xem → không có nút. Xoá bản ghi đã dùng → 409 → gợi ý nút "Tắt" (`disabled=true`). Trùng tên/mã → 409.

| Trang | Route | Ghi | Trường | Ghi chú riêng |
|---|---|---|---|---|
| P19 Mặt hàng | `/items` | A, K | `item_code`, `item_name`, nhóm, ĐVT, `is_stock_item`, `min_qty`, giá mua chuẩn, giá bán chuẩn, `disabled` | `item_code` chỉ chữ/số `. _ - /`, **không sửa sau khi tạo**; đã có sổ kho thì khoá ĐVT và `is_stock_item` (409). Lọc thêm `item_group_id`. Chi tiết item: link "Xem tồn" (P14 lọc item) |
| P20 Nhóm hàng | `/item-groups` | A, K | `name`, `disabled` | phẳng, không cây |
| P21 Đơn vị tính | `/uoms` | A, K | `name`, `disabled` | không quy đổi |
| P22 Kho | `/warehouses` | A, K | `name`, `disabled` | phẳng |
| P23 Khách hàng | `/customers` | A, B | `customer_name`, `phone`, `email`, `disabled` | chi tiết: link "Hoá đơn", "Công nợ" (nếu có quyền) |
| P24 Nhà cung cấp | `/suppliers` | A, M | `supplier_name`, `phone`, `email`, `disabled` | như trên |
| P25 Phương thức thanh toán | `/modes-of-payment` | A | `name` | không có `disabled` |

### 3.8 Quản trị

#### P26 — Người dùng `/admin/users`
- **Quyền:** A.
- **Nội dung:** bảng email, họ tên, role (chip), trạng thái (hoạt động/khoá), ngày tạo. Tạo user: email, họ tên, mật khẩu, chọn ≥ 1 role (checkbox 4 role). Sửa: họ tên, role, khoá/mở khoá. "Đặt lại mật khẩu".
- **API:** `GET /users`, `GET /users/:id`, `POST /users`, `PATCH /users/:id`, `PUT /users/:id/password`.
- **Tình huống:**
  - Gỡ ADMIN / khoá ADMIN cuối cùng → 409.
  - Email trùng → 409.
  - Khoá user / đặt lại mật khẩu → phiên của user đó mất hiệu lực ngay (hiện ghi chú).
  - ADMIN tự gỡ role của chính mình → sau khi lưu, refetch `/auth/me` và cập nhật menu.

#### P27 — Kiểm tra toàn vẹn `/admin/integrity`
- **Quyền:** A.
- **Nội dung:** nút "Chạy kiểm tra"; kết quả: thời điểm, OK / có lệch, danh sách nhóm đã kiểm (`checks`), bảng lỗi (`check`, `ref`, giá trị mong đợi, thực tế). Ghi chú: chỉ đọc, không tự sửa; job chạy 01:00 hằng ngày và gửi thông báo khi lệch.
- **API:** `GET /reports/integrity`.

### 3.9 Trang lỗi
- **403** "Bạn không có quyền" + về trang chủ. **404** "Không tìm thấy" (route lạ, hoặc API trả 404 cho `:id`). **Lỗi chung** (500 / mất mạng): thông báo + nút thử lại; Error Boundary bọc từng trang để lỗi một trang không làm trắng cả app.

---

## 4. Kiểm tra theo luồng người dùng (mỗi bước phải có trang)

| # | Luồng | Trang đi qua |
|---|---|---|
| 1 | ADMIN dựng hệ thống: tạo user + role, danh mục | P26 → P20–P25 → P19 |
| 2 | Khai tồn đầu kỳ | P16 (Nhập) → P14 |
| 3 | Mua: đặt → nhận → hoá đơn → trả tiền (nhiều lần) | P05 → P06 → P07 → P11 (×n) → P13 |
| 4 | Trả hàng NCC, nhận bù | P06 (Trả hàng) → P06 (PR mới từ PO) |
| 5 | Bán: đặt → giao → hoá đơn → thu tiền | P08 → P09 → P10 → P11 → P12 |
| 6 | Khách trả hàng; trả để hoàn tiền → đóng SO | P09 (Khách trả) → P08 (Đóng) |
| 7 | Xuất huỷ / dùng nội bộ, chuyển kho | P16 (Xuất / Chuyển) → P15 |
| 8 | Huỷ ngược chuỗi (PE → SINV → DN → SO) | P11 → P10 → P09 → P08 (Cancel từng cái; lỗi 409 dẫn đúng thứ tự) |
| 9 | Hoá đơn quá hạn → thông báo → thu tiền | P03 → P10 → P11 |
| 10 | Tồn thấp → thông báo → đặt mua | P03 → P14 → P05 |
| 11 | Đối soát cuối tháng | P17, P18, P12, P13, P15 |
| 12 | Nghi lệch dữ liệu | P03 → P27 |
| 13 | Đổi mật khẩu; bị khoá giữa phiên; đổi role giữa phiên | P04; P01 (401); menu tự cập nhật (403 → refetch) |
| 14 | Thủ kho đối chiếu hàng vào/ra | P05, P06, P08, P09 (chỉ xem) + P14, P15, P16 |

---

## 5. Ma trận trang × role (đối chiếu Roles.md mục 4)

| Trang | ADMIN | STOCK | SALES | PURCHASE |
|---|---|---|---|---|
| P01–P04 chung, P14 Tồn kho | ✓ | ✓ | ✓ | ✓ |
| P05 PO, P06 PR | Ghi | Xem | – | Ghi |
| P07 PINV, P13 Phải trả, P18 Sổ mua | Ghi/Xem | – | – | Ghi/Xem |
| P08 SO, P09 DN | Ghi | Xem | Ghi | – |
| P10 SINV, P12 Phải thu, P17 Sổ bán | Ghi/Xem | – | Ghi/Xem | – |
| P11 Phiếu thu | Ghi | – | Ghi | – |
| P11 Phiếu chi | Ghi | – | – | Ghi |
| P15 Sổ kho, P16 Phiếu kho | Ghi/Xem | Ghi/Xem | – | – |
| P19–P22 Item, nhóm, ĐVT, kho | Ghi | Ghi | Xem | Xem |
| P23 Khách hàng | Ghi | Xem | Ghi | Xem |
| P24 Nhà cung cấp | Ghi | Xem | Xem | Ghi |
| P25 Phương thức TT | Ghi | Xem | Xem | Xem |
| P26 Người dùng, P27 Toàn vẹn | ✓ | – | – | – |

User nhiều role = hợp các cột. Ma trận này phải trùng `auth/permissions.ts` trên FE và `@Roles()` ở backend.

---

## 6. API phục vụ FE (đã có) & còn lại

| API | Dùng ở trang |
|---|---|
| `GET /<doc>/:id/connections` (PO, PR, PINV, SO, DN, SINV, PE) → `sources`, `targets`, `returns`, `payments`, đã lọc theo quyền | P05–P11 (khối Liên kết) |
| Dòng PR / PINV / DN / SINV kèm `purchase_order_item.parent`, `purchase_receipt_item.parent`, `sales_order_item.parent`, `delivery_note_item.parent` (`{ id, name }`) | P06, P07, P09, P10 ("từ PO-0001" trên dòng) |
| Danh sách chứng từ: `from_date`, `to_date`, `status` nhiều giá trị | P05–P11, P16 |
| Lọc theo chứng từ nguồn: PR `purchase_order_id`; PINV `purchase_order_id`, `purchase_receipt_id`; DN `sales_order_id`; SINV `sales_order_id`, `delivery_note_id` | P05, P06, P08, P09 |
| Hoá đơn `outstanding=true` | P02, P11 (chọn hoá đơn), P12/P13 (drill-down) |
| `stock/balance`: `min_qty`, `below_min_qty`, lọc `below_min=true`, `bin_id` | P02, P03, P14 |
| **Còn lại (tuỳ chọn):** `GET /reports/dashboard` | P02 — chưa có thì gọi song song |

Chi tiết tham số: Swagger `/api/docs`.

---

## 7. Không làm trang (ngoài phạm vi — Overview mục 4)

Quotation, Material Request, Credit/Debit Note, Stock Reconciliation, Amend, workflow duyệt, GL/kế toán, thuế, đa tiền tệ, serial/batch, BOM, email/WebSocket (thông báo dùng polling), tự sửa hồ sơ cá nhân, quên mật khẩu qua email, in PDF phía server. Tuỳ chọn không cần API: in hoá đơn bằng CSS in của trình duyệt, xuất CSV phía FE.

---

## 8. Thứ tự làm

1. Khung: router, layout, auth (P01, P04), trang lỗi, thành phần dùng chung mục 2.
2. Danh mục P19–P25 (kiểm `MasterCrudPage`).
3. Bổ sung API mục 6 ở backend (song song được với bước 2).
4. Bộ chứng từ: P16 (đơn giản nhất) → P05 → P06 → P07 → P08 → P09 → P10.
5. Thu chi P11, công nợ P12–P13.
6. Kho P14–P15, báo cáo P17–P18.
7. Dashboard P02, thông báo P03, quản trị P26–P27.
8. E2E Playwright theo mục 4, kiểm ma trận mục 5 với tài khoản demo từng role.

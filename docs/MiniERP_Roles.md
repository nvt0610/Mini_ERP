# Mini ERP – Role & phân quyền

> Nguồn sự thật cho phân quyền. Liên quan: `MiniERP_Overview.md` (mục 4, 5.1), `MiniERP_Schema.md` (bảng `user`, `user_role`).
> Giống ERPNext: role cố định, **1 user có thể có nhiều role** (ERPNext: bảng `Has Role` trên User).

## 1. Bốn role mặc định

| Role | Tương ứng ERPNext | Là ai | Phụ trách |
|---|---|---|---|
| `ADMIN` | System Manager | Chủ shop / quản trị | Làm được mọi thứ + quản lý user |
| `STOCK` | Stock User | Thủ kho | Coi kho: hàng hoá, kho, xem tồn, nhập/xuất/chuyển kho ngoài mua bán (Stock Entry) |
| `SALES` | Sales User | Nhân viên bán hàng | Khách hàng, đơn bán, giao hàng, hoá đơn bán cho khách, thu tiền |
| `PURCHASE` | Purchase User | Nhân viên mua hàng | Nhà cung cấp, đơn mua, **nhập kho hàng mua**, hoá đơn mua, trả tiền NCC |

## 2. Một user nhiều role

**Có.** Bảng `user_role (user_id, role)`; một user có từ 1 đến 4 role.

- Quyền của user = **hợp** quyền các role đang có. Vd. thủ kho kiêm nhận hàng → `STOCK + PURCHASE`; bán hàng kiêm coi kho → `SALES + STOCK`.
- Có `ADMIN` thì không cần gán thêm role khác.
- Đổi role chỉ ADMIN làm, **có hiệu lực ngay** (guard đọc role từ DB mỗi request). Khoá user hoặc đổi mật khẩu → access token đang dùng bị 401 ngay.
- User phải còn ít nhất 1 role; hệ thống phải còn ít nhất 1 ADMIN đang `enabled`.

## 3. Quyền chung (mọi user đã đăng nhập)

- Đăng nhập, refresh token, đăng xuất.
- Xem và đánh dấu đã đọc **notification của chính mình**.
- **Xem** master data: Item, Item Group, UOM, Warehouse, Customer, Supplier, Mode of Payment — để chọn khi lập chứng từ.
- **Xem tồn kho** (Stock Balance) — để bán/mua biết còn hàng.

## 4. Ma trận quyền

Ký hiệu: **C** tạo/sửa/xoá Draft · **S** Submit · **X** Cancel · **R** chỉ xem · **–** không truy cập.

### Master data

| | ADMIN | STOCK | SALES | PURCHASE |
|---|---|---|---|---|
| User, gán role | C | – | – | – |
| Item, Item Group, UOM | C | C | R | R |
| Warehouse | C | C | R | R |
| Customer | C | R | C | R |
| Supplier | C | R | R | C |
| Mode of Payment | C | R | R | R |

> Master đã có giao dịch chỉ được `disabled`, không xoá (mọi role, kể cả ADMIN).

### Chứng từ

| Chứng từ | ADMIN | STOCK | SALES | PURCHASE |
|---|---|---|---|---|
| Purchase Order | C S X | R | – | C S X |
| Purchase Receipt – nhập kho hàng mua (+ return) | C S X | R | – | C S X |
| Purchase Invoice | C S X | – | – | C S X |
| Payment Entry – Pay | C S X | – | – | C S X |
| Sales Order | C S X | R | C S X | – |
| Delivery Note – xuất kho giao khách (+ return) | C S X | R | C S X | – |
| Sales Invoice – hoá đơn bán cho khách | C S X | – | C S X | – |
| Payment Entry – Receive | C S X | – | C S X | – |
| Stock Entry (Receipt / Issue / Transfer) | C S X | C S X | – | – |

STOCK xem được PO/PR/SO/DN để đối chiếu hàng vào/ra kho. Cần thủ kho tự lập PR/DN → gán thêm `PURCHASE`/`SALES`.

### Báo cáo

| Báo cáo | ADMIN | STOCK | SALES | PURCHASE |
|---|---|---|---|---|
| Stock Balance | R | R | R | R |
| Stock Ledger (lịch sử nhập/xuất, giá vốn) | R | R | – | – |
| Sales Register, Accounts Receivable | R | – | R | – |
| Purchase Register, Accounts Payable | R | – | – | R |

### Notification

| Loại | Gửi cho user có role |
|---|---|
| `STOCK_LOW` (tồn < `min_qty`) | STOCK, ADMIN |
| `INVOICE_OVERDUE` – Sales Invoice | SALES, ADMIN |
| `INVOICE_OVERDUE` – Purchase Invoice | PURCHASE, ADMIN |
| `DATA_INTEGRITY` (job kiểm tra toàn vẹn 01:00 phát hiện lệch) | ADMIN |

User nhiều role nhận 1 notification, không nhận trùng.

## 5. Tóm tắt theo role

### ADMIN
- **Làm được:** mọi thứ; tạo user, gán/bỏ role, disable user.
- **Không làm được:** điều hệ thống cấm với mọi người — sửa/xoá chứng từ đã Submit, xoá master đã có giao dịch, cancel chứng từ còn chứng từ sau link vào, xuất kho làm tồn âm, tự gỡ ADMIN cuối cùng.

### STOCK (coi kho)
- **Làm được:** quản lý Item/Item Group/UOM/Warehouse; lập – submit – cancel Stock Entry (tồn đầu kỳ, xuất hủy/xuất dùng, chuyển kho); xem PO/PR/SO/DN; xem Stock Balance, Stock Ledger.
- **Không làm được:** lập PO, PR, SO, DN, hoá đơn, thanh toán; tạo Customer/Supplier; xem doanh số, công nợ; quản lý user.

### SALES (bán hàng)
- **Làm được:** quản lý Customer; lập – submit – cancel Sales Order, Delivery Note (+ trả hàng bán), Sales Invoice, Payment Entry Receive; xem tồn kho; xem Sales Register, công nợ phải thu.
- **Không làm được:** mọi chứng từ mua (PO, PR, PINV, PE Pay); Stock Entry; sửa Item/Warehouse/Supplier; xem Stock Ledger, công nợ phải trả; quản lý user.

### PURCHASE (mua hàng + nhập kho)
- **Làm được:** quản lý Supplier; lập – submit – cancel Purchase Order, Purchase Receipt (nhập kho, + trả hàng mua), Purchase Invoice, Payment Entry Pay; xem tồn kho; xem Purchase Register, công nợ phải trả.
- **Không làm được:** mọi chứng từ bán (SO, DN, SINV, PE Receive); Stock Entry; sửa Item/Warehouse/Customer; xem Stock Ledger, công nợ phải thu; quản lý user.

## 6. Cài đặt trong code

- Access token chứa `roles` (chỉ để FE hiển thị) và `tv` (token_version); guard đọc user + role mới nhất từ DB; `@CurrentUser()` trả `{ id, roles }`.
- `GET /api/reports/integrity` (kiểm tra toàn vẹn dữ liệu): chỉ ADMIN.
- `JwtAuthGuard` global, `@Public()` cho login/refresh/logout/health.
- `@Roles('PURCHASE', 'STOCK')` = cho qua nếu user có **ít nhất 1** role trong danh sách; có `ADMIN` luôn qua.
- Payment Entry dùng chung 1 controller → service kiểm tra thêm: `Pay` cần PURCHASE, `Receive` cần SALES; danh sách chỉ trả loại phiếu user có quyền.
- `POST /api/accounts/refresh-overdue` (đánh dấu hoá đơn quá hạn): chỉ ADMIN.
- Close/Reopen PO dùng quyền của PO (PURCHASE), Close/Reopen SO dùng quyền của SO (SALES).
- Submit/Cancel dùng cùng quyền với tạo (không tách quyền Submit như Role Permission của ERPNext, không Amend, không workflow duyệt).
- Thiếu role → `403`; chưa đăng nhập/token hết hạn → `401`.

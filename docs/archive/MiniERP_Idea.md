# Mini ERP – Kho & Bán hàng

## Ý tưởng thô
- Web quản lý kho + bán hàng cho shop/doanh nghiệp nhỏ.
- Mô phỏng lõi **ERPNext/Odoo** (đặt tên, luồng chứng từ, sổ kho) → sau này chuyển sang ERPNext/Odoo dễ.
- Mục tiêu: luyện NestJS + tư duy ERP, làm project chính cho CV.

---

## Kỹ thuật

### Stack
- **Backend:** NestJS, TypeScript, Prisma, PostgreSQL
- **Hạ tầng:** Redis (cache, rate limit, lock), BullMQ (job nền)
- **Auth:** JWT + refresh token, RBAC theo role
- **Frontend:** React (mức đủ dùng)
- **DevOps:** Docker Compose, GitHub Actions (lint, test, build), deploy demo
- **Test:** Jest, Supertest

### Danh mục gốc (Master data)
User, Role, Item, UOM (+ quy đổi), Warehouse, Customer, Supplier.
Mọi bảng nghiệp vụ có audit fields (`created_by`, `updated_at`…).

### Vòng đời chứng từ (theo ERPNext)
`docstatus`: **0 Draft → 1 Submitted → 2 Cancelled**
- Draft: sửa thoải mái, chưa ảnh hưởng kho.
- Submit: khoá chứng từ, ghi sổ kho (trong 1 transaction).
- Cancel: không xoá, ghi bút toán đảo ngược.

### Luồng chứng từ
```
Purchase Order → Purchase Receipt (nhập kho)
Sales Order    → Delivery Note (xuất kho) → Sales Invoice
Stock Entry: chuyển kho / điều chỉnh tồn
```

### Sổ kho (lõi quan trọng nhất)
- `stock_ledger_entry`: mỗi lần nhập/xuất ghi 1 dòng (item, warehouse, qty +/-, rate, voucher_type, voucher_no).
- `bin`: tồn hiện tại theo item + warehouse (cập nhật cùng transaction).
- Không bao giờ sửa tồn trực tiếp; tồn = tổng ledger.
- Giá vốn: Moving Average trước, FIFO sau.
- Xuất kho đồng thời: `SELECT ... FOR UPDATE` trên `bin` hoặc Redis lock; chặn tồn âm.

### Job nền (BullMQ)
- Cảnh báo tồn kho dưới mức tối thiểu.
- Tính lại giá vốn khi submit/cancel chứng từ cũ (repost).
- Xuất báo cáo Excel/PDF.

### Báo cáo
- Doanh thu theo ngày/sản phẩm, tồn kho theo kho, hàng bán chậm, giá trị tồn (PostgreSQL Views).

---

## Lộ trình
1. **MVP:** master data + auth/RBAC + Purchase Receipt + Delivery Note + sổ kho + tồn kho.
2. Sales Order/Invoice, Stock Entry, cancel đảo ngược.
3. Unit test giá vốn + integration test luồng submit.
4. Redis + BullMQ (cảnh báo tồn, repost).
5. Báo cáo.
6. CI/CD, deploy, README có sơ đồ.
7. Sau: kế toán (GL Entry), sản xuất (BOM, Work Order).

## Mở rộng (không bắt buộc)
- **Power BI:** user read-only kết nối Postgres, đọc các Views báo cáo, dựng dashboard kiểu fact/dimension.
- **SaaS:** thêm `company_id` + Guard lọc theo company, sau đó thử Row-Level Security.

### Chừa đường ngay từ đầu (tốn ít công)
- Truy vấn dữ liệu đi qua repository/service, không query rải rác → sau thêm filter `company_id` 1 chỗ.
- Context request (user, role) gom 1 chỗ → sau gắn thêm company.
- Báo cáo viết thành PostgreSQL Views có tên rõ ràng → Power BI đọc thẳng, không phải sửa backend.
- Dùng UUID cho khoá chính, lưu thời gian dạng UTC.

## Ghi chú
- Đối chiếu source ERPNext: `erpnext/stock/stock_ledger.py`, `erpnext/stock/doctype/bin`.
- Odoo tương đương: `stock.move`, `stock.quant`.
- Giữ phạm vi nhỏ, xong MVP mới mở rộng.

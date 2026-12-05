---
name: erp-api-for-frontend
description: Quy tắc khi thêm/sửa API backend Mini ERP để frontend dùng được — giữ hợp đồng OpenAPI (Swagger đầy đủ để FE sinh client), filter danh sách (ngày, nhiều status, chứng từ nguồn, còn nợ), endpoint liên kết chứng từ (connections), cờ tồn thấp, endpoint dashboard, không phá tương thích. Dùng khi thêm endpoint/field/filter mới cho FE, khi FE báo thiếu dữ liệu, hoặc khi đổi DTO/route đang được frontend gọi.
---

# API cho Frontend (Mini ERP)

> **Hiện trạng:** mục 2–4 đã làm — `src/common/dto/doc-list-query.dto.ts` (`DocListQueryDto`, `StatusFilter`, `BoolFilter`, `docWhere`, `postingDateWhere`), `src/common/document/connections.{service,view}.ts`, `stock-report.controller.ts`; e2e `test/frontend-api.e2e-spec.ts`. Mục 5 (dashboard) chưa làm. Thêm loại chứng từ mới → dùng lại các helper này.

> Quy ước code backend ở `nest-module-conventions`; nghiệp vụ ở `erp-document-lifecycle`, `stock-ledger`. FE sinh type từ `/api/docs-json` (`erp-frontend-conventions` mục 3) — **Swagger là hợp đồng**.

## 1. Hợp đồng OpenAPI

- Mỗi endpoint có `@ApiOkResponse` / `@ApiCreatedResponse` với **class View** (không trả `unknown`/`any`), lỗi qua `ErrorResponse`, `@ApiQuery` / DTO query có `@ApiPropertyOptional` + enum. FE không sinh được type từ thứ Swagger không mô tả.
- Enum/status: khai báo `enum` trong decorator bằng giá trị chữ ERPNext (`erp-enums.ts`), để FE có union type.
- Decimal trả **chuỗi**; ngày trả ISO UTC. Đừng đổi sang number.
- Giữ dạng phân trang `{ data, total, page, page_size }`, `page_size` ≤ 100.
- **Không phá tương thích**: thêm field / query mới là optional; đổi tên/xoá field = phải sửa FE cùng commit. Sau khi đổi, chạy `npm run gen:api` ở `frontend/` và để `tsc -b` xanh.
- Kiểm tra hợp đồng: e2e gọi endpoint mới, khẳng định cả field mới lẫn quyền (403 cho role sai) — theo skill `api-contract-testing` khi đổi DTO đang dùng.

## 2. Filter danh sách chứng từ (chuẩn chung)

Mọi `*ListQueryDto` của chứng từ nên có, dùng chung một base:

| Query | Ý nghĩa | Ghi chú |
|---|---|---|
| `q` | tìm theo số chứng từ | đã có |
| `docstatus` | 0/1/2 | đã có |
| `status` | **một hoặc nhiều** giá trị: `status=Unpaid&status=Overdue` | `@Transform` về mảng → `{ in: [...] }`; validate từng giá trị thuộc enum |
| `from_date`, `to_date` | lọc `posting_date`, `YYYY-MM-DD`, theo `APP_TIMEZONE` | dùng lại helper ngày nghiệp vụ như Register/Stock Ledger |
| `<party>_id` | đối tác | đã có |
| `purchase_order_id` / `sales_order_id` (trên PR/DN/hoá đơn), `purchase_receipt_id` / `delivery_note_id` (trên hoá đơn) | chứng từ nguồn | lọc qua `items: { some: { <src>_item: { parent_id } } }` |
| `outstanding` (hoá đơn) | `true` = còn nợ (`outstanding_amount > 0`, docstatus 1) | |
| `is_return` | PR/DN | đã có |

Không thêm sort tự do; nếu cần, whitelist cột (`sort=posting_date|-grand_total`).

## 3. Liên kết chứng từ (connections)

`GET /<doc>/:id/connections` — quyền đọc như `GET /<doc>/:id`. Trả gọn, không cả dòng hàng:

```ts
class DocLink { doctype: string; id: string; name: string; docstatus: number; status: string | null; }
class ConnectionsView { sources: DocLink[]; targets: DocLink[]; returns: DocLink[]; payments: DocLink[]; }
```

- PO → targets: PR, PINV (qua link dòng). SO → DN, SINV.
- PR/DN → sources: PO/SO; targets: hoá đơn; returns: phiếu trả.
- Hoá đơn → sources: PR/DN (+ PO/SO); payments: phiếu thu/chi.
- Chỉ trả chứng từ mà user có quyền **đọc** doctype đó (STOCK xem PO không thấy hoá đơn) — lọc theo role, không trả 403 cả cục.
- Thêm `name` chứng từ nguồn vào View dòng hàng (vd. `purchase_order_item.parent.name`) khi FE cần hiện "từ PO-0001" trên từng dòng.

## 4. Tồn kho cho FE

- `GET /stock/balance` trả thêm `min_qty` (của item) và `below_min_qty: boolean`; query `below_min=true` lọc hàng dưới mức tối thiểu. Logic khớp view `v_stock_balance` (một định nghĩa — tốt nhất đọc từ view hoặc dùng chung biểu thức).

## 5. Dashboard (tuỳ chọn)

`GET /reports/dashboard` — một lần gọi, **mỗi khối chỉ trả nếu user có quyền** khối đó:

| Khối | Role | Nội dung |
|---|---|---|
| `stock` | ADMIN, STOCK (+ mọi role xem số tồn thấp) | số item dưới min, top 5 |
| `receivable` | ADMIN, SALES | tổng phải thu, quá hạn, số hoá đơn Overdue |
| `payable` | ADMIN, PURCHASE | tương tự phải trả |
| `drafts` | theo quyền ghi từng doctype | số chứng từ Draft của từng loại |
| `notifications` | mọi user | `unread_count` |

Query đọc view `v_*`, không cache (quyết định 12 trong Overview).

## 6. Khi xong

- e2e: filter mới (đúng/sai giá trị enum → 400), connections theo từng role, `below_min_qty`.
- Cập nhật `docs/MiniERP_Overview.md` (mục module tương ứng), `docs/todo/todo.md`, Swagger tự cập nhật.

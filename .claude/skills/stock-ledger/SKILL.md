---
name: stock-ledger
description: Quy tắc sổ kho của Mini ERP — Stock Ledger Entry (SLE) + Bin, giá vốn Moving Average, lock Bin bằng SELECT FOR UPDATE, chặn tồn âm, cancel bằng SLE đảo ngược, Stock Entry Receipt/Issue/Transfer, trả hàng PR/DN. Dùng khi viết hoặc sửa StockLedgerService, bất kỳ chứng từ làm đổi tồn (Purchase Receipt, Delivery Note, Stock Entry và bản return), báo cáo Stock Balance/Stock Ledger, hoặc test giá vốn và đồng thời.
---

# Stock Ledger (Mini ERP)

Nguồn sự thật: `docs/MiniERP_Overview.md` mục 3, 5.4, 5.5, 5.6, 5.8 và `docs/MiniERP_Schema.md` mục 3. Vòng đời chứng từ (docstatus, transaction submit/cancel, link dòng) xem skill `erp-document-lifecycle`. Đối chiếu ERPNext: `erpnext/stock/stock_ledger.py`, `erpnext/stock/doctype/bin/bin.py`.

## 1. Bất biến

1. **Chỉ PR, DN, Stock Entry** (kể cả PR/DN `is_return`) được làm đổi tồn. Invoice, Order, Payment không bao giờ ghi SLE.
2. **Tồn = tổng sổ**: với mỗi (item, warehouse), `bin.actual_qty = Σ sle.actual_qty` của các SLE `is_cancelled = false`; `bin.stock_value = bin.actual_qty × bin.valuation_rate`. Bin chỉ là cache của sổ — mọi thay đổi Bin phải đi kèm SLE trong cùng transaction.
3. SLE **bất biến**: không UPDATE số liệu, không DELETE. Cancel chỉ được đặt `is_cancelled = true` và ghi SLE đảo ngược.
4. Item `is_stock_item = false` → bỏ qua, không ghi SLE/Bin.
5. Không cho tồn âm: dòng xuất làm `qty_after_transaction < 0` → throw, rollback cả chứng từ.
6. Mọi ghi sổ chạy bên trong transaction của chứng từ (nhận `tx` từ caller); `StockLedgerService` **không** tự mở `$transaction`.
7. Số học dùng `Prisma.Decimal`, không dùng `number`. Làm tròn chỉ khi lưu (qty 3 chữ số, rate/value theo scale cột trong schema).

## 2. API của StockLedgerService

```ts
interface SleInput {
  item_id: string; warehouse_id: string;
  actual_qty: Decimal;         // + nhập, − xuất
  incoming_rate?: Decimal;     // bắt buộc khi nhập; với return/transfer xem mục 4
  voucher_type: 'Purchase Receipt' | 'Delivery Note' | 'Stock Entry';
  voucher_id: string; voucher_detail_id: string;
  posting_datetime: Date;
}
post(tx, entries: SleInput[], user): Promise<SleResult[]>    // submit
cancel(tx, voucher_type, voucher_id, user): Promise<void>    // cancel
```

`post` trả về `valuation_rate` thực tế từng dòng xuất — caller cần nó cho DN (giá vốn) và Transfer.

## 3. Thuật toán post (mỗi dòng)

1. **Gom & sắp xếp** các cặp (item_id, warehouse_id) theo thứ tự cố định `item_id, warehouse_id` rồi lock một lượt — tránh deadlock giữa 2 chứng từ cùng chạm nhiều Bin.
2. **Đảm bảo Bin tồn tại rồi lock** (bin unique `(item_id, warehouse_id)`):
   ```sql
   INSERT INTO bin (id, item_id, warehouse_id, actual_qty, valuation_rate, stock_value, created_at, updated_at, created_by)
   VALUES (gen_random_uuid(), $1, $2, 0, 0, 0, now(), now(), $3) ON CONFLICT (item_id, warehouse_id) DO NOTHING;
   SELECT * FROM bin WHERE item_id = $1 AND warehouse_id = $2 FOR UPDATE;
   ```
   Prisma: dùng `tx.$queryRaw` cho hai lệnh này. `updated_at` là `@updatedAt` không có default ở DB → SQL raw phải tự set. DB còn có CHECK `bin.actual_qty >= 0` làm lớp chặn thứ hai, nhưng service vẫn phải kiểm tra trước để trả lỗi rõ ràng. Không dùng Redis lock thay cho row lock (Redis để cache, không để đảm bảo tính đúng sổ).
3. **Tính** với `prev_qty, prev_rate, prev_value` lấy từ Bin đã lock:
   - **Nhập** (`actual_qty > 0`, rate nhập `in_rate`):
     `new_qty = prev_qty + q`; `new_value = prev_value + q × in_rate`; `new_rate = new_value / new_qty`.
   - **Xuất thường** (`actual_qty < 0`): rate xuất = `prev_rate`.
     `new_qty = prev_qty + q` (q âm) → nếu `< 0` throw `BadRequestException` nêu item, kho, tồn hiện có, số cần xuất.
     `new_value = new_qty × prev_rate`; `new_rate = prev_rate` (xuất không đổi giá bình quân).
   - **Xuất theo giá chỉ định** (PR return, xem mục 4): `new_value = prev_value + q × out_rate`; `new_rate = new_qty > 0 ? new_value / new_qty : prev_rate`.
   - Khi `new_qty = 0` → `new_value = 0`, giữ `new_rate = prev_rate`.
4. **Ghi SLE**: `actual_qty = q`, `qty_after_transaction = new_qty`, `incoming_rate` (chỉ dòng nhập), `valuation_rate = new_rate`, `stock_value_difference = new_value − prev_value`, `voucher_*`, `posting_datetime`, `is_cancelled = false`.
5. **Cập nhật Bin**: `actual_qty = new_qty`, `valuation_rate = new_rate`, `stock_value = new_value`.
6. Nếu cùng một chứng từ có nhiều dòng chạm cùng một Bin → xử lý tuần tự theo `idx`, mỗi dòng dùng kết quả dòng trước (không lock lại).

## 4. Giá vào/ra theo từng loại chứng từ

| Chứng từ | Dòng SLE | Rate |
|---|---|---|
| Purchase Receipt | + tại `warehouse_id` dòng | `incoming_rate = rate` của dòng PR |
| PR return (`is_return`) | − tại kho dòng gốc | xuất theo **rate dòng PR gốc** (`return_against_item_id`), không theo bình quân |
| Delivery Note | − tại `warehouse_id` dòng | bình quân hiện tại (`prev_rate`); lưu lại `valuation_rate` của SLE để làm giá vốn |
| DN return (`is_return`) | + tại kho dòng gốc | `incoming_rate` = `valuation_rate` của **SLE xuất gốc** (tra theo `voucher_detail_id` = dòng DN gốc) — "giá vốn lúc xuất", không phải giá bán |
| Stock Entry – Material Receipt | + tại `t_warehouse_id` | `basic_rate` của dòng |
| Stock Entry – Material Issue | − tại `s_warehouse_id` | bình quân hiện tại |
| Stock Entry – Material Transfer | − tại `s_warehouse_id`, rồi + tại `t_warehouse_id` | xuất theo bình quân kho nguồn; nhập vào kho đích đúng rate vừa xuất |

Validate Stock Entry theo type: Receipt bắt buộc `t_warehouse_id` và cấm `s_warehouse_id`; Issue ngược lại; Transfer cần cả hai và `s ≠ t`. Tồn đầu kỳ nhập bằng Material Receipt (không có Stock Reconciliation).

## 5. Cancel

Trong cùng transaction với `docstatus = 2` của chứng từ:

1. Lấy các SLE `voucher_type, voucher_id`, `is_cancelled = false`; lock Bin liên quan theo đúng thứ tự mục 3.1.
2. Với mỗi SLE gốc: ghi SLE đảo ngược `actual_qty = −gốc.actual_qty`, `stock_value_difference = −gốc.stock_value_difference`; Bin: `new_qty = prev_qty − gốc.actual_qty`, `new_value = prev_value − gốc.stock_value_difference`, `new_rate = new_qty > 0 ? new_value / new_qty : prev_rate`.
3. Đặt `is_cancelled = true` cho **cả** SLE gốc lẫn SLE đảo ngược (giống ERPNext) → báo cáo Stock Ledger lọc `is_cancelled = false` sẽ không thấy cả hai.
4. Cancel một chứng từ **nhập** có thể làm tồn âm (hàng đã bị xuất) → chặn y như xuất thường.

Giới hạn đã chấp nhận: không có repost. Cancel chứng từ cũ khi đã có giao dịch sau đó thì giá bình quân của các giao dịch sau **không** được tính lại. Không cho posting lùi ngày (`posting_datetime` = thời điểm submit, `posting_date` chứng từ = ngày submit theo giờ VN) để giữ sổ đúng thứ tự. Lọc sổ theo ngày dùng `businessDayStart()` (`src/common/time.ts`), không dùng 00:00 UTC.

Trả hàng chỉ đổi tồn qua SLE của chính chứng từ return; cập nhật `returned_qty`/`received_qty`/`delivered_qty` là việc của `erp-document-lifecycle`, không ghi thêm SLE nào khác.

## 6. Sau commit

Không enqueue trong transaction. Sau khi commit, với mỗi Bin đã đổi mà `actual_qty < item.min_qty` → đẩy job BullMQ tạo notification `STOCK_LOW` cho user role STOCK và ADMIN. Cache Redis của báo cáo tồn (nếu có) bị xoá cũng sau commit.

## 7. Index & báo cáo

- Index bắt buộc: `stock_ledger_entry(item_id, warehouse_id, posting_datetime)`, `stock_ledger_entry(voucher_type, voucher_id)`, unique `bin(item_id, warehouse_id)`.
- Chống ghi trùng: partial unique `stock_ledger_entry(voucher_detail_id, warehouse_id) WHERE is_cancelled = false` (thêm tay trong migration `returns_and_status`). Lỗi unique ở đây = bug submit 2 lần → không bắt rồi bỏ qua. Vì vậy khi cancel phải đặt `is_cancelled = true` cho SLE gốc **trước** khi insert SLE đảo ngược (SLE đảo ngược insert luôn với `is_cancelled = true`).
- `voucher_*` là polymorphic, không có FK → validate voucher tồn tại trong service.
- Báo cáo là PostgreSQL View: Stock Balance đọc `bin`; Stock Ledger đọc `stock_ledger_entry WHERE is_cancelled = false`.

## 8. Test bắt buộc

Unit test (hàm tính thuần, không DB):
- [ ] Nhập 10 @100 rồi 10 @200 → rate 150, value 3000.
- [ ] Xuất 5 sau đó → rate giữ 150, value 2250.
- [ ] Xuất về 0 → value 0, rate giữ nguyên.
- [ ] PR return theo rate gốc làm đổi bình quân đúng công thức.
- [ ] DN return nhập lại đúng giá vốn lúc xuất, không phải giá bán.
- [ ] Transfer: kho đích nhận đúng rate kho nguồn.

Integration/e2e (Postgres thật trong Docker, không mock Prisma):
- [ ] Bất biến `bin.actual_qty = Σ sle.actual_qty (is_cancelled = false)` đúng sau mọi kịch bản.
- [ ] Xuất vượt tồn → lỗi, không có SLE nào được ghi, Bin không đổi.
- [ ] **Đồng thời**: tồn 10, bắn song song 2 DN mỗi cái xuất 7 (`Promise.all`) → đúng 1 thành công, 1 lỗi tồn âm, Bin = 3.
- [ ] 2 chứng từ chạm cùng 2 Bin theo thứ tự ngược nhau chạy song song → không deadlock.
- [ ] Submit rồi cancel → Bin về đúng giá trị trước, SLE gốc và đảo ngược đều `is_cancelled = true`.
- [ ] Cancel PR khi hàng đã xuất hết → bị chặn tồn âm.

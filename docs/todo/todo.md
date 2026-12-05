# Mini ERP — TODO Backend

> Đọc file này đầu mỗi phiên làm việc. Làm xong mục nào: đánh `[x]`, ghi commit/ngày, và cập nhật `docs/MiniERP_Overview.md` nếu là tính năng.
> Frontend không nằm trong file này. Cập nhật lần cuối: 2026-12-05.

## Nên làm sớm (nhỏ, ảnh hưởng thật)

- [x] CI chạy test BullMQ với Redis thật (`jobs-redis.e2e-spec.ts`) — qua ở `e7eca24`
- [ ] **Graceful shutdown**: `main.ts` gọi `app.enableShutdownHooks()` để `docker stop` đóng worker BullMQ + kết nối DB đúng cách
- [ ] **CORS theo env**: bỏ cố định `http://localhost:5173` trong `main.ts`, dùng `CORS_ORIGIN` (thêm vào `validateEnv`, `.env.example`, compose)
- [ ] **Chạy thật `docker compose up`** (chưa chạy lần nào vì Docker máy dev tắt)
  - Seed dùng `ts-node`, image production không có → build sẵn seed để chạy bằng `docker compose exec`, hoặc giữ cách seed từ host như README
- [ ] **`trust proxy`** khi đặt sau nginx/proxy — nếu không, rate limit đăng nhập coi mọi user là một IP

## Vận hành / triển khai

- [ ] **Deploy** (lộ trình tuần 8): chọn nơi chạy (VPS / Render / Fly…), Postgres + Redis managed, biến môi trường production
- [ ] **User DB chỉ đọc cho Power BI** (Overview mục 8): role chỉ `SELECT` trên các view `v_*`
- [ ] **Log có cấu trúc + request id**, ghi lỗi 500 không lường trước (hiện chỉ log mặc định của Nest)
- [ ] **Prisma 7**: chuyển cấu hình `package.json#prisma` sang `prisma.config.ts`
- [ ] *(tuỳ chọn)* **CI nhanh hơn** (~2 phút 30): tách unit và e2e thành 2 job song song

## Bảo mật (nâng cấp, không gấp)

- [ ] **Thu hồi access token ngay** khi user bị tắt / đổi role (hiện token cũ còn dùng tối đa 15 phút — giới hạn đã chấp nhận): thêm `token_version` vào user, kiểm tra ở guard

## Báo cáo / dữ liệu

- [ ] *(để sau)* **Cache Redis cho báo cáo** — chỉ làm khi query chậm; phải kèm xoá cache khi chứng từ thay đổi
- [ ] *(gợi ý)* **Job kiểm tra toàn vẹn định kỳ**: Bin = Σ SLE, `outstanding_amount` khớp phiếu thu/chi → lệch thì báo ADMIN
- [ ] *(tuỳ chọn)* **Seed chứng từ demo** bằng script gọi API (PO → PR → SO → DN → hoá đơn → thanh toán)

## Ngoài phạm vi (đã chốt — không làm)

Credit/Debit Note (hoàn tiền trên hoá đơn), repost giá vốn / posting lùi ngày, FIFO, Stock Reconciliation, Price List, đa tiền tệ, thuế, GL, serial/batch, workflow duyệt, Amend, thông báo email/WebSocket, đa công ty (`company_id` — đã chừa đường mở rộng). Nguồn: `docs/MiniERP_Overview.md` mục 4.

## Đã xong (tham khảo nhanh)

Auth (JWT + refresh xoay vòng, nhiều role, rate limit) · Master data · Stock (SLE, Bin, Moving Average, Stock Entry) · Buying (PO → PR → PINV, trả hàng) · Selling (SO → DN → SINV, trả hàng) · Payment (thu/chi, tuổi nợ AR/AP) · BullMQ + Notification (tồn thấp, quá hạn) · View báo cáo + Sales/Purchase Register · Swagger · Docker/Compose · CI · README · seed demo.

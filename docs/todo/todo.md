# Mini ERP — TODO Backend

> Đọc file này đầu mỗi phiên làm việc. Làm xong mục nào: đánh `[x]`, ghi commit/ngày, và cập nhật `docs/MiniERP_Overview.md` nếu là tính năng.
> Frontend không nằm trong file này. Cập nhật lần cuối: 2026-12-05 (xong nhóm "Nên làm sớm").

## Nên làm sớm (nhỏ, ảnh hưởng thật)

- [x] CI chạy test BullMQ với Redis thật (`jobs-redis.e2e-spec.ts`) — qua ở `e7eca24`
- [x] **Graceful shutdown**: `enableShutdownHooks()` + `exec node` trong Dockerfile (node là PID 1 nhận SIGTERM) — `docker stop` thoát mã 0 trong ~1s
- [x] **CORS theo env**: `CORS_ORIGIN` (nhiều origin, phẩy), kiểm tra định dạng lúc khởi động
- [x] **Chạy thật `docker compose up`**: 3 service healthy, migration tự áp, BullMQ + Redis tạo thông báo qua worker; seed biên dịch sẵn (`npm run seed:prod` / `seed:demo:prod` trong container)
- [x] **`TRUST_PROXY`** (true / số tầng / danh sách IP) cho rate limit sau proxy

## Vận hành / triển khai

- [ ] **Deploy** (lộ trình tuần 8): **cần user chọn** nơi chạy (VPS / Render / Fly…) + tài khoản; Postgres + Redis managed, biến môi trường production (`CORS_ORIGIN`, `TRUST_PROXY`, `LOG_LEVEL`…)
- [x] **User DB chỉ đọc cho Power BI**: `npm run db:bi-user` (container: `db:bi-user:prod`) — chỉ SELECT trên view `v_*`, bảng gốc bị từ chối; chạy lại sau migration thêm view
- [x] **Log có cấu trúc + request id**: pino (JSON ở production, pretty ở dev), `x-request-id` nhận/trả, không ghi Authorization, mọi log Nest kể cả lỗi 500 đi qua pino; `LOG_LEVEL`
- [x] **Prisma 7**: `backend/prisma.config.ts` (nạp dotenv, seed), bỏ `package.json#prisma`, image Docker có file config
- [x] **CI tách job**: `backend-check` (lint, build, unit) ‖ `backend-e2e` (Postgres + Redis) ‖ `frontend`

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

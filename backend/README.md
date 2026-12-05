# Mini ERP — Backend

NestJS + Prisma + PostgreSQL. Hướng dẫn chạy, test, kiến trúc: xem [README gốc](../README.md).

| Lệnh | Việc |
|---|---|
| `npm run start:dev` | Chạy dev (Swagger: `/api/docs`) |
| `npm run build` / `npm run start:prod` | Build / chạy bản build |
| `npm run lint` / `npm run lint:check` | Lint có sửa / chỉ kiểm tra (CI) |
| `npm test` | Unit test |
| `npm run test:db:prepare` → `npm run test:e2e` | Chuẩn bị DB `_test` → e2e |
| `npm run prisma:migrate -- --name <tên>` | Tạo migration mới (dev) |
| `npm run prisma:seed` | ADMIN đầu tiên + phương thức thanh toán |
| `npm run seed:demo` | Dữ liệu demo |
| `npm run seed:demo-docs` | Chứng từ demo (qua service thật) |
| `npm run db:bi-user` | User PostgreSQL chỉ đọc view báo cáo (Power BI) |

Biến môi trường: [.env.example](.env.example) — thiếu/sai biến bắt buộc thì app dừng ngay lúc khởi động.

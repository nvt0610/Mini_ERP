// Cấu hình Prisma CLI (thay cho `package.json#prisma`, bị bỏ ở Prisma 7).
// Có file này thì Prisma KHÔNG tự đọc .env nữa → nạp dotenv ở đây.
import 'dotenv/config';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    path: path.join('prisma', 'migrations'),
    seed: 'ts-node prisma/seed.ts',
  },
});

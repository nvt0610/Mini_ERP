/**
 * Tạo / cập nhật user PostgreSQL CHỈ ĐỌC cho Power BI / công cụ BI (Overview mục 8).
 * User này chỉ SELECT được các view báo cáo `v_*` — không thấy bảng gốc (password_hash,
 * refresh_token...), không ghi được gì.
 *
 * Chạy: npm run db:bi-user   (cần BI_DB_USER, BI_DB_PASSWORD; DATABASE_URL là user có quyền tạo role)
 * Chạy lại sau mỗi migration thêm view mới để cấp quyền cho view đó. Chạy lại an toàn.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/** Tên role chỉ cho chữ thường, số, gạch dưới — vì tên role không truyền được bằng tham số SQL. */
const SAFE_IDENT = /^[a-z_][a-z0-9_]{2,62}$/;

async function main(): Promise<void> {
  const user = process.env.BI_DB_USER ?? 'mini_erp_bi';
  const password = process.env.BI_DB_PASSWORD;
  if (!SAFE_IDENT.test(user)) {
    throw new Error(
      'BI_DB_USER chỉ gồm chữ thường, số, gạch dưới (3–63 ký tự)',
    );
  }
  if (!password || password.length < 12) {
    throw new Error('Cần BI_DB_PASSWORD (>= 12 ký tự)');
  }
  const db = (
    await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`
  )[0].db;
  const views = (
    await prisma.$queryRaw<{ name: string }[]>`
      SELECT table_name AS name FROM information_schema.views
      WHERE table_schema = 'public' AND table_name LIKE 'v\\_%'
      ORDER BY 1`
  ).map((v) => v.name);

  const exists =
    (
      await prisma.$queryRaw<
        { n: number }[]
      >`SELECT count(*)::int AS n FROM pg_roles WHERE rolname = ${user}`
    )[0].n > 0;
  // Mật khẩu là literal trong DDL nên escape dấu nháy; tên role đã qua SAFE_IDENT.
  const pw = `'${password.replace(/'/g, "''")}'`;
  await prisma.$executeRawUnsafe(
    exists
      ? `ALTER ROLE "${user}" WITH LOGIN PASSWORD ${pw}`
      : `CREATE ROLE "${user}" WITH LOGIN PASSWORD ${pw} NOSUPERUSER NOCREATEDB NOCREATEROLE`,
  );
  await prisma.$executeRawUnsafe(
    `GRANT CONNECT ON DATABASE "${db}" TO "${user}"`,
  );
  await prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${user}"`);
  // Bỏ mọi quyền trên bảng (phòng trường hợp từng được cấp), chỉ giữ SELECT trên view.
  await prisma.$executeRawUnsafe(
    `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM "${user}"`,
  );
  for (const v of views) {
    await prisma.$executeRawUnsafe(`GRANT SELECT ON "${v}" TO "${user}"`);
  }
  console.log(
    `User BI "${user}" ${exists ? 'đã cập nhật' : 'đã tạo'}: SELECT trên ${views.length} view (${views.join(', ')}).`,
  );
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

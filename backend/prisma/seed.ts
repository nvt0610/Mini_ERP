/**
 * Seed tối thiểu: tạo ADMIN đầu tiên nếu chưa có.
 * Chạy: npm run prisma:seed   (đọc SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD từ .env)
 * Chạy lại an toàn: user đã tồn tại thì chỉ đảm bảo có role ADMIN, không đổi mật khẩu.
 */
import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
import { hashPassword } from '../src/modules/auth/password';

const prisma = new PrismaClient();

/** Phương thức thanh toán mặc định (docs/MiniERP_Schema.md mục 6). */
async function seedModesOfPayment(): Promise<void> {
  for (const name of ['Cash', 'Bank Transfer']) {
    await prisma.modeOfPayment.upsert({
      where: { name },
      create: { name },
      update: {},
    });
  }
}

async function main(): Promise<void> {
  await seedModesOfPayment();

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    throw new Error(
      'Cần SEED_ADMIN_EMAIL và SEED_ADMIN_PASSWORD (>= 8 ký tự) trong .env',
    );
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.userRole.upsert({
      where: { user_id_role: { user_id: existing.id, role: Role.ADMIN } },
      create: { user_id: existing.id, role: Role.ADMIN },
      update: {},
    });
    console.log(`ADMIN ${email} đã tồn tại — giữ nguyên mật khẩu.`);
    return;
  }

  await prisma.user.create({
    data: {
      email,
      full_name: 'Administrator',
      password_hash: await hashPassword(password),
      roles: { create: [{ role: Role.ADMIN }] },
    },
  });
  console.log(`Đã tạo ADMIN ${email}.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

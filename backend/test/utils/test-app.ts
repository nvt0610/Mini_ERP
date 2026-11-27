import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import { AppModule } from '../../src/app.module';
import { hashPassword } from '../../src/modules/auth/password';
import { setupApp } from '../../src/setup-app';

export async function createTestApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  setupApp(app);
  await app.init();
  return app;
}

/** Xoá sạch dữ liệu mọi bảng nghiệp vụ trong DB test (giữ bảng migration). */
export async function truncateAll(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

export async function createUser(
  prisma: PrismaClient,
  email: string,
  password: string,
  roles: Role[],
  enabled = true,
) {
  return prisma.user.create({
    data: {
      email,
      full_name: email.split('@')[0],
      enabled,
      password_hash: await hashPassword(password),
      roles: { create: roles.map((role) => ({ role })) },
    },
  });
}

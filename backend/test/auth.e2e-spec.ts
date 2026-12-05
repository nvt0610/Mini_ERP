import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

const PASSWORD = 'mat-khau-test-123';

interface TokenBody {
  access_token: string;
  refresh_token: string;
}

describe('Auth & Users (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const http = () => request(app.getHttpServer());

  const login = async (email: string, password = PASSWORD) => {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body as TokenBody & { user: { id: string; roles: Role[] } };
  };
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
  });

  beforeEach(async () => {
    await truncateAll(prisma);
    await createUser(prisma, 'admin@test.local', PASSWORD, [Role.ADMIN]);
    await createUser(prisma, 'sales@test.local', PASSWORD, [Role.SALES]);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('đăng nhập', () => {
    it('đúng mật khẩu → trả token + user, không có password_hash', async () => {
      const body = await login('admin@test.local');
      expect(body.access_token).toEqual(expect.any(String));
      expect(body.refresh_token).toEqual(expect.any(String));
      expect(body.user).toMatchObject({
        email: 'admin@test.local',
        roles: ['ADMIN'],
      });
      expect(body.user).not.toHaveProperty('password_hash');
    });

    it('email viết hoa/khoảng trắng vẫn đăng nhập được', async () => {
      await http()
        .post('/api/auth/login')
        .send({ email: '  ADMIN@test.local ', password: PASSWORD })
        .expect(200);
    });

    it('sai mật khẩu và email không tồn tại → cùng 401, cùng thông báo', async () => {
      const wrong = await http()
        .post('/api/auth/login')
        .send({ email: 'admin@test.local', password: 'sai-mat-khau' })
        .expect(401);
      const unknown = await http()
        .post('/api/auth/login')
        .send({ email: 'khong-co@test.local', password: 'sai-mat-khau' })
        .expect(401);
      const message = (r: request.Response) =>
        (r.body as { message: string }).message;
      expect(message(wrong)).toBe(message(unknown));
    });

    it('user bị disable không đăng nhập được', async () => {
      await createUser(prisma, 'off@test.local', PASSWORD, [Role.STOCK], false);
      await http()
        .post('/api/auth/login')
        .send({ email: 'off@test.local', password: PASSWORD })
        .expect(401);
    });

    it('body có field lạ → 400', async () => {
      await http()
        .post('/api/auth/login')
        .send({ email: 'admin@test.local', password: PASSWORD, role: 'ADMIN' })
        .expect(400);
    });
  });

  describe('access token', () => {
    it('route cần đăng nhập: thiếu token hoặc token rác → 401', async () => {
      await http().get('/api/auth/me').expect(401);
      await http().get('/api/auth/me').set(bearer('rac.rac.rac')).expect(401);
    });

    it('GET /auth/me trả đúng user', async () => {
      const { access_token } = await login('sales@test.local');
      const res = await http()
        .get('/api/auth/me')
        .set(bearer(access_token))
        .expect(200);
      expect(res.body).toMatchObject({
        email: 'sales@test.local',
        roles: ['SALES'],
      });
    });
  });

  describe('refresh token', () => {
    it('refresh xoay vòng: token cũ hết dùng được, token mới dùng được', async () => {
      const first = await login('sales@test.local');
      const res = await http()
        .post('/api/auth/refresh')
        .send({ refresh_token: first.refresh_token })
        .expect(200);
      const second = res.body as TokenBody;
      expect(second.refresh_token).not.toBe(first.refresh_token);
      await http()
        .get('/api/auth/me')
        .set(bearer(second.access_token))
        .expect(200);
    });

    it('dùng lại refresh token đã xoay → 401 và thu hồi luôn token mới (phát hiện bị lộ)', async () => {
      const first = await login('sales@test.local');
      const res = await http()
        .post('/api/auth/refresh')
        .send({ refresh_token: first.refresh_token })
        .expect(200);
      const second = res.body as TokenBody;

      await http()
        .post('/api/auth/refresh')
        .send({ refresh_token: first.refresh_token })
        .expect(401);
      await http()
        .post('/api/auth/refresh')
        .send({ refresh_token: second.refresh_token })
        .expect(401);
    });

    it('logout thu hồi refresh token', async () => {
      const { refresh_token } = await login('sales@test.local');
      await http().post('/api/auth/logout').send({ refresh_token }).expect(204);
      await http()
        .post('/api/auth/refresh')
        .send({ refresh_token })
        .expect(401);
    });

    it('refresh token lưu dạng hash, không lưu nguyên văn', async () => {
      const { refresh_token } = await login('sales@test.local');
      const rows = await prisma.refreshToken.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0].token_hash).not.toBe(refresh_token);
    });
  });

  describe('đổi mật khẩu', () => {
    it('đổi xong: mật khẩu cũ hết hiệu lực, mọi phiên cũ bị thu hồi', async () => {
      const { access_token, refresh_token } = await login('sales@test.local');
      await http()
        .post('/api/auth/change-password')
        .set(bearer(access_token))
        .send({ current_password: PASSWORD, new_password: 'mat-khau-moi-456' })
        .expect(204);

      await http()
        .post('/api/auth/login')
        .send({ email: 'sales@test.local', password: PASSWORD })
        .expect(401);
      await login('sales@test.local', 'mat-khau-moi-456');
      await http()
        .post('/api/auth/refresh')
        .send({ refresh_token })
        .expect(401);
    });

    it('sai mật khẩu hiện tại → 401', async () => {
      const { access_token } = await login('sales@test.local');
      await http()
        .post('/api/auth/change-password')
        .set(bearer(access_token))
        .send({
          current_password: 'sai-roi-nhe',
          new_password: 'mat-khau-moi-456',
        })
        .expect(401);
    });
  });

  describe('quản lý user (chỉ ADMIN)', () => {
    it('SALES gọi /users → 403; ADMIN → 200', async () => {
      const sales = await login('sales@test.local');
      await http()
        .get('/api/users')
        .set(bearer(sales.access_token))
        .expect(403);

      const admin = await login('admin@test.local');
      const res = await http()
        .get('/api/users')
        .set(bearer(admin.access_token))
        .expect(200);
      expect(res.body).toMatchObject({ total: 2, page: 1, page_size: 20 });
    });

    it('tạo user nhiều role; created_by = ADMIN đang đăng nhập; token mang đủ roles', async () => {
      const admin = await login('admin@test.local');
      const res = await http()
        .post('/api/users')
        .set(bearer(admin.access_token))
        .send({
          email: 'Kho@Test.local',
          full_name: 'Thủ kho',
          password: PASSWORD,
          roles: ['STOCK', 'PURCHASE'],
        })
        .expect(201);
      expect(res.body).toMatchObject({
        email: 'kho@test.local',
        roles: ['STOCK', 'PURCHASE'],
      });

      const row = await prisma.user.findUniqueOrThrow({
        where: { email: 'kho@test.local' },
      });
      expect(row.created_by).toBe(admin.user.id);

      const kho = await login('kho@test.local');
      expect(kho.user.roles).toEqual(['STOCK', 'PURCHASE']);
    });

    it('email trùng → 409; role không hợp lệ hoặc rỗng → 400', async () => {
      const admin = await login('admin@test.local');
      const base = { full_name: 'X', password: PASSWORD };
      await http()
        .post('/api/users')
        .set(bearer(admin.access_token))
        .send({ ...base, email: 'sales@test.local', roles: ['SALES'] })
        .expect(409);
      await http()
        .post('/api/users')
        .set(bearer(admin.access_token))
        .send({ ...base, email: 'a@test.local', roles: ['KE_TOAN'] })
        .expect(400);
      await http()
        .post('/api/users')
        .set(bearer(admin.access_token))
        .send({ ...base, email: 'b@test.local', roles: [] })
        .expect(400);
    });

    it('đổi role → refresh token cũ của user đó bị thu hồi, đăng nhập lại có role mới', async () => {
      const admin = await login('admin@test.local');
      const sales = await login('sales@test.local');
      await http()
        .patch(`/api/users/${sales.user.id}`)
        .set(bearer(admin.access_token))
        .send({ roles: ['SALES', 'STOCK'] })
        .expect(200);

      await http()
        .post('/api/auth/refresh')
        .send({ refresh_token: sales.refresh_token })
        .expect(401);
      expect((await login('sales@test.local')).user.roles).toEqual([
        'STOCK',
        'SALES',
      ]);
    });

    it('không được gỡ role hay disable ADMIN cuối cùng → 409', async () => {
      const admin = await login('admin@test.local');
      await http()
        .patch(`/api/users/${admin.user.id}`)
        .set(bearer(admin.access_token))
        .send({ roles: ['SALES'] })
        .expect(409);
      await http()
        .patch(`/api/users/${admin.user.id}`)
        .set(bearer(admin.access_token))
        .send({ enabled: false })
        .expect(409);
      const roles = await prisma.userRole.findMany({
        where: { user_id: admin.user.id },
      });
      expect(roles.map((r) => r.role)).toEqual(['ADMIN']);
    });

    it('2 ADMIN cùng lúc tự gỡ ADMIN của mình → đúng 1 request thành công', async () => {
      await createUser(prisma, 'admin2@test.local', PASSWORD, [Role.ADMIN]);
      const a1 = await login('admin@test.local');
      const a2 = await login('admin2@test.local');

      const results = await Promise.all(
        [a1, a2].map((a) =>
          http()
            .patch(`/api/users/${a.user.id}`)
            .set(bearer(a.access_token))
            .send({ roles: ['SALES'] }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const admins = await prisma.userRole.count({
        where: { role: Role.ADMIN },
      });
      expect(admins).toBe(1);
    });

    it('ADMIN đặt lại mật khẩu → user đăng nhập bằng mật khẩu mới', async () => {
      const admin = await login('admin@test.local');
      const sales = await login('sales@test.local');
      await http()
        .put(`/api/users/${sales.user.id}/password`)
        .set(bearer(admin.access_token))
        .send({ password: 'mat-khau-admin-dat' })
        .expect(204);
      await login('sales@test.local', 'mat-khau-admin-dat');
      await http()
        .post('/api/auth/refresh')
        .send({ refresh_token: sales.refresh_token })
        .expect(401);
    });

    it('id không phải UUID → 400; UUID không tồn tại → 404', async () => {
      const admin = await login('admin@test.local');
      await http()
        .get('/api/users/abc')
        .set(bearer(admin.access_token))
        .expect(400);
      await http()
        .get('/api/users/00000000-0000-4000-8000-000000000000')
        .set(bearer(admin.access_token))
        .expect(404);
    });
  });

  describe('thu hồi access token ngay (không chờ hết 15 phút)', () => {
    it('khoá user → access token đang dùng bị 401 ngay', async () => {
      const admin = await login('admin@test.local');
      const sales = await login('sales@test.local');
      await http()
        .get('/api/auth/me')
        .set(bearer(sales.access_token))
        .expect(200);
      await http()
        .patch(`/api/users/${sales.user.id}`)
        .set(bearer(admin.access_token))
        .send({ enabled: false })
        .expect(200);
      await http()
        .get('/api/auth/me')
        .set(bearer(sales.access_token))
        .expect(401);
    });

    it('gỡ role → token cũ mất quyền ngay; thêm role → có quyền ngay', async () => {
      const admin = await login('admin@test.local');
      const sales = await login('sales@test.local');
      await http()
        .get('/api/customers')
        .set(bearer(sales.access_token))
        .expect(200);
      await http()
        .post('/api/customers')
        .set(bearer(sales.access_token))
        .send({ customer_name: 'KH A' })
        .expect(201);
      await http()
        .patch(`/api/users/${sales.user.id}`)
        .set(bearer(admin.access_token))
        .send({ roles: ['STOCK'] })
        .expect(200);
      await http()
        .post('/api/customers')
        .set(bearer(sales.access_token))
        .send({ customer_name: 'KH B' })
        .expect(403);
      await http()
        .post('/api/item-groups')
        .set(bearer(sales.access_token))
        .send({ name: 'Nhóm mới' })
        .expect(201);
    });

    it('đổi mật khẩu / ADMIN đặt lại mật khẩu → access token cũ 401 ngay', async () => {
      const admin = await login('admin@test.local');
      const sales = await login('sales@test.local');
      await http()
        .post('/api/auth/change-password')
        .set(bearer(sales.access_token))
        .send({ current_password: PASSWORD, new_password: 'mat-khau-moi-456' })
        .expect(204);
      await http()
        .get('/api/auth/me')
        .set(bearer(sales.access_token))
        .expect(401);

      const again = await login('sales@test.local', 'mat-khau-moi-456');
      await http()
        .put(`/api/users/${again.user.id}/password`)
        .set(bearer(admin.access_token))
        .send({ password: 'mat-khau-admin-dat' })
        .expect(204);
      await http()
        .get('/api/auth/me')
        .set(bearer(again.access_token))
        .expect(401);
      // ADMIN đổi mật khẩu người khác không ảnh hưởng token của ADMIN
      await http()
        .get('/api/auth/me')
        .set(bearer(admin.access_token))
        .expect(200);
    });
  });
});

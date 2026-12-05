import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp } from './utils/test-app';

describe('Bảo mật HTTP (e2e)', () => {
  let app: INestApplication<App>;
  const saved = process.env.AUTH_RATE_LIMIT;

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT = '3';
    app = await createTestApp();
  });

  afterAll(async () => {
    process.env.AUTH_RATE_LIMIT = saved;
    await app.close();
  });

  it('login quá AUTH_RATE_LIMIT lần/phút → 429', async () => {
    const login = () =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'khong-co@test.local', password: 'sai-mat-khau' });
    for (let i = 0; i < 3; i++) await login().expect(401);
    await login().expect(429);
  });

  it('route khác không bị giới hạn', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer()).get('/api/health').expect(200);
    }
  });

  it('có header bảo mật của helmet', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain(
      "default-src 'self'",
    );
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('mỗi response có x-request-id: tạo mới, hoặc giữ id hợp lệ client gửi', async () => {
    const fresh = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);
    expect(fresh.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const kept = await request(app.getHttpServer())
      .get('/api/health')
      .set('x-request-id', 'trace-abc-12345')
      .expect(200);
    expect(kept.headers['x-request-id']).toBe('trace-abc-12345');

    // id có ký tự lạ (chèn dòng vào log) → bỏ, tạo id mới
    const bad = await request(app.getHttpServer())
      .get('/api/health')
      .set('x-request-id', 'x y<script>')
      .expect(200);
    expect(bad.headers['x-request-id']).not.toBe('x y<script>');
  });
});

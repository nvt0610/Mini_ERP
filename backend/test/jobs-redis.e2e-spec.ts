import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import { Queue } from 'bullmq';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

/**
 * Nhánh BullMQ thật (có Redis). Chỉ chạy khi có TEST_REDIS_URL (CI có Redis service);
 * máy dev không có Redis thì bỏ qua — các e2e khác đã phủ logic qua chế độ inline.
 */
const REDIS = process.env.TEST_REDIS_URL;
const maybe = REDIS ? describe : describe.skip;
const PASSWORD = 'mat-khau-test-123';

/** Job chạy bất đồng bộ trong worker → chờ tới khi điều kiện đúng (tối đa 10s). */
async function eventually(check: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 50; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Hết thời gian chờ job BullMQ');
}

maybe('Jobs qua BullMQ + Redis thật (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let queue: Queue;
  let token: string;

  beforeAll(async () => {
    process.env.REDIS_URL = REDIS;
    app = await createTestApp();
    prisma = new PrismaClient();
    queue = new Queue('mini-erp', { connection: { url: REDIS } });
  });

  afterAll(async () => {
    await queue.obliterate({ force: true });
    await queue.close();
    await app.close();
    await prisma.$disconnect();
    delete process.env.REDIS_URL;
  });

  beforeEach(async () => {
    await truncateAll(prisma);
    await createUser(prisma, 'stock@test.local', PASSWORD, [Role.STOCK]);
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'stock@test.local', password: PASSWORD });
    token = (res.body as { access_token: string }).access_token;
  });

  it('đăng ký lịch Overdue hằng ngày 00:05 theo giờ VN', async () => {
    const schedulers = await queue.getJobSchedulers();
    expect(schedulers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'invoice.refresh-overdue',
          pattern: '5 0 * * *',
          tz: 'Asia/Ho_Chi_Minh',
        }),
      ]),
    );
  });

  it('xuất kho dưới min_qty → worker tạo thông báo STOCK_LOW (bất đồng bộ)', async () => {
    const g = await prisma.itemGroup.create({ data: { name: 'G' } });
    const u = await prisma.uom.create({ data: { name: 'Cái' } });
    const item = await prisma.item.create({
      data: {
        item_code: 'SP-1',
        item_name: 'Bút',
        item_group_id: g.id,
        uom_id: u.id,
        min_qty: 10,
      },
    });
    const wh = await prisma.warehouse.create({ data: { name: 'Kho A' } });
    const auth = { Authorization: `Bearer ${token}` };
    const submit = async (type: string, line: Record<string, unknown>) => {
      const res = await request(app.getHttpServer())
        .post('/api/stock-entries')
        .set(auth)
        .send({
          stock_entry_type: type,
          items: [{ item_id: item.id, ...line }],
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/stock-entries/${(res.body as { id: string }).id}/submit`)
        .set(auth)
        .expect(200);
    };
    await submit('Material Receipt', {
      t_warehouse_id: wh.id,
      qty: 12,
      basic_rate: 100,
    });
    await submit('Material Issue', { s_warehouse_id: wh.id, qty: 5 });

    await eventually(
      async () =>
        (await prisma.notification.count({ where: { kind: 'STOCK_LOW' } })) > 0,
    );
    const n = await prisma.notification.findFirstOrThrow({
      where: { kind: 'STOCK_LOW' },
    });
    expect(n.title).toBe('Tồn thấp: SP-1 tại Kho A còn 7 (tối thiểu 10)');
  });
});

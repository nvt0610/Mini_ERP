import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

const PASSWORD = 'mat-khau-test-123';

interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  ref_doctype: string;
  is_read: boolean;
}
interface Page {
  data: NotificationRow[];
  total: number;
  unread_count: number;
}

/** Không có REDIS_URL trong test → job chạy inline ngay sau commit, kết quả xác định. */
describe('Notification & jobs (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const token: Partial<Record<Role, string>> = {};
  let itemId: string;
  let serviceId: string;
  let A: string;
  let customer: string;

  const http = () => request(app.getHttpServer());
  const as = (role: Role) => ({ Authorization: `Bearer ${token[role]}` });
  const mine = async (role: Role, query = '') =>
    (await http().get(`/api/notifications${query}`).set(as(role)).expect(200))
      .body as Page;

  const stockEntry = async (type: string, line: Record<string, unknown>) => {
    const res = await http()
      .post('/api/stock-entries')
      .set(as(Role.STOCK))
      .send({ stock_entry_type: type, items: [{ item_id: itemId, ...line }] })
      .expect(201);
    const id = (res.body as { id: string }).id;
    await http()
      .post(`/api/stock-entries/${id}/submit`)
      .set(as(Role.STOCK))
      .expect(200);
    return id;
  };
  const issue = (qty: number) =>
    stockEntry('Material Issue', { s_warehouse_id: A, qty });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
  });

  beforeEach(async () => {
    await truncateAll(prisma);
    for (const role of Object.values(Role)) {
      const email = `${role.toLowerCase()}@test.local`;
      await createUser(prisma, email, PASSWORD, [role]);
      const res = await http()
        .post('/api/auth/login')
        .send({ email, password: PASSWORD });
      token[role] = (res.body as { access_token: string }).access_token;
    }
    const g = await prisma.itemGroup.create({ data: { name: 'G' } });
    const u = await prisma.uom.create({ data: { name: 'Cái' } });
    itemId = (
      await prisma.item.create({
        data: {
          item_code: 'SP-1',
          item_name: 'Bút',
          item_group_id: g.id,
          uom_id: u.id,
          min_qty: 10,
        },
      })
    ).id;
    serviceId = (
      await prisma.item.create({
        data: {
          item_code: 'DV-1',
          item_name: 'Dịch vụ',
          item_group_id: g.id,
          uom_id: u.id,
          is_stock_item: false,
        },
      })
    ).id;
    A = (await prisma.warehouse.create({ data: { name: 'Kho A' } })).id;
    customer = (
      await prisma.customer.create({ data: { customer_name: 'KH 1' } })
    ).id;
    await stockEntry('Material Receipt', {
      t_warehouse_id: A,
      qty: 20,
      basic_rate: 100,
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('STOCK_LOW', () => {
    it('tồn còn trên mức tối thiểu → không báo', async () => {
      await issue(5); // còn 15 ≥ 10
      expect((await mine(Role.STOCK)).total).toBe(0);
    });

    it('xuống dưới min_qty → báo cho STOCK và ADMIN, không báo SALES/PURCHASE', async () => {
      await issue(15); // còn 5 < 10
      const stock = await mine(Role.STOCK);
      expect(stock).toMatchObject({ total: 1, unread_count: 1 });
      expect(stock.data[0]).toMatchObject({
        kind: 'STOCK_LOW',
        ref_doctype: 'Bin',
        is_read: false,
      });
      expect(stock.data[0].title).toBe(
        'Tồn thấp: SP-1 tại Kho A còn 5 (tối thiểu 10)',
      );
      expect((await mine(Role.ADMIN)).total).toBe(1);
      expect((await mine(Role.SALES)).total).toBe(0);
      expect((await mine(Role.PURCHASE)).total).toBe(0);
    });

    it('không spam: còn thông báo chưa đọc thì lần xuất sau không tạo thêm; đọc rồi thì báo lại', async () => {
      await issue(15);
      await issue(1);
      expect((await mine(Role.STOCK)).total).toBe(1);

      const first = (await mine(Role.STOCK)).data[0];
      await http()
        .post(`/api/notifications/${first.id}/read`)
        .set(as(Role.STOCK))
        .expect(204);
      await issue(1);
      const after = await mine(Role.STOCK);
      expect(after).toMatchObject({ total: 2, unread_count: 1 });
    });

    it('phiếu giao hàng (DN) làm tồn thấp cũng báo', async () => {
      const dn = await http()
        .post('/api/delivery-notes')
        .set(as(Role.SALES))
        .send({
          customer_id: customer,
          items: [{ item_id: itemId, warehouse_id: A, qty: 12 }],
        })
        .expect(201);
      await http()
        .post(`/api/delivery-notes/${(dn.body as { id: string }).id}/submit`)
        .set(as(Role.SALES))
        .expect(200);
      expect((await mine(Role.STOCK)).data[0].title).toContain('còn 8');
    });

    it('cancel phiếu nhập làm tồn thấp cũng báo', async () => {
      const id = await stockEntry('Material Receipt', {
        t_warehouse_id: A,
        qty: 5,
        basic_rate: 100,
      });
      await issue(14); // còn 11
      expect((await mine(Role.STOCK)).total).toBe(0);
      await http()
        .post(`/api/stock-entries/${id}/cancel`)
        .set(as(Role.STOCK))
        .expect(200); // còn 6
      expect((await mine(Role.STOCK)).total).toBe(1);
    });
  });

  describe('INVOICE_OVERDUE', () => {
    it('refresh-overdue: báo SALES + ADMIN cho hoá đơn bán quá hạn; chạy lại không báo trùng', async () => {
      const inv = await http()
        .post('/api/sales-invoices')
        .set(as(Role.SALES))
        .send({
          customer_id: customer,
          due_date: '2099-01-01',
          items: [{ item_id: serviceId, qty: 1, rate: 500 }],
        })
        .expect(201);
      const invId = (inv.body as { id: string }).id;
      await http()
        .post(`/api/sales-invoices/${invId}/submit`)
        .set(as(Role.SALES))
        .expect(200);
      await prisma.salesInvoice.update({
        where: { id: invId },
        data: { due_date: new Date('2020-01-01T00:00:00Z') },
      });

      await http()
        .post('/api/accounts/refresh-overdue')
        .set(as(Role.ADMIN))
        .expect(200);
      const sales = await mine(Role.SALES, '?kind=INVOICE_OVERDUE');
      expect(sales.total).toBe(1);
      expect(sales.data[0].title).toBe(
        'Hoá đơn quá hạn: SINV-0001 (KH 1) còn phải thu 500',
      );
      expect((await mine(Role.ADMIN, '?kind=INVOICE_OVERDUE')).total).toBe(1);
      expect((await mine(Role.PURCHASE)).total).toBe(0);

      const again = await http()
        .post('/api/accounts/refresh-overdue')
        .set(as(Role.ADMIN))
        .expect(200);
      expect(again.body).toEqual({ sales_invoices: 0, purchase_invoices: 0 });
      expect((await mine(Role.SALES)).total).toBe(1);
    });
  });

  describe('API thông báo', () => {
    it('lọc chưa đọc, đánh dấu tất cả đã đọc, chỉ thao tác được thông báo của mình', async () => {
      await issue(15);
      const n = (await mine(Role.STOCK)).data[0];
      // ADMIN cũng có bản riêng; STOCK không đọc được bản của ADMIN và ngược lại
      const adminN = (await mine(Role.ADMIN)).data[0];
      await http()
        .post(`/api/notifications/${adminN.id}/read`)
        .set(as(Role.STOCK))
        .expect(404);

      expect((await mine(Role.STOCK, '?is_read=false')).total).toBe(1);
      const res = await http()
        .post('/api/notifications/read-all')
        .set(as(Role.STOCK))
        .expect(200);
      expect(res.body).toEqual({ updated: 1 });
      expect(await mine(Role.STOCK)).toMatchObject({
        total: 1,
        unread_count: 0,
      });
      expect((await mine(Role.STOCK, '?is_read=false')).total).toBe(0);
      expect(n.is_read).toBe(false);
      // của ADMIN vẫn chưa đọc
      expect((await mine(Role.ADMIN)).unread_count).toBe(1);
    });

    it('chưa đăng nhập → 401; id sai → 400', async () => {
      await http().get('/api/notifications').expect(401);
      await http()
        .post('/api/notifications/abc/read')
        .set(as(Role.STOCK))
        .expect(400);
    });
  });
});

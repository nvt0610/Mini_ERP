import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { IntegrityService } from '../src/modules/report/integrity.service';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

const PASSWORD = 'mat-khau-test-123';

interface RegisterPage {
  data: {
    name: string;
    party_name: string;
    grand_total: string;
    paid_amount: string;
    outstanding_amount: string;
    status: string;
    item_count: number;
  }[];
  total: number;
  totals: {
    invoice_count: number;
    grand_total: string;
    paid_amount: string;
    outstanding_amount: string;
  };
}

describe('Report: Sales / Purchase Register (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const token: Partial<Record<Role, string>> = {};
  let serviceId: string;
  let c1: string;
  let c2: string;
  let supplier: string;
  let cash: string;

  const http = () => request(app.getHttpServer());
  const as = (role: Role) => ({ Authorization: `Bearer ${token[role]}` });
  const register = async (kind: string, query = '', role: Role = Role.SALES) =>
    (
      await http()
        .get(`/api/reports/${kind}-register${query}`)
        .set(as(role))
        .expect(200)
    ).body as RegisterPage;

  const salesInvoice = async (customer: string, amount: number, lines = 1) => {
    const res = await http()
      .post('/api/sales-invoices')
      .set(as(Role.SALES))
      .send({
        customer_id: customer,
        items: Array.from({ length: lines }, () => ({
          item_id: serviceId,
          qty: 1,
          rate: amount / lines,
        })),
      })
      .expect(201);
    const id = (res.body as { id: string }).id;
    await http()
      .post(`/api/sales-invoices/${id}/submit`)
      .set(as(Role.SALES))
      .expect(200);
    return id;
  };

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
    const u = await prisma.uom.create({ data: { name: 'Giờ' } });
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
    c1 = (await prisma.customer.create({ data: { customer_name: 'An Phát' } }))
      .id;
    c2 = (await prisma.customer.create({ data: { customer_name: 'Minh Tâm' } }))
      .id;
    supplier = (
      await prisma.supplier.create({ data: { supplier_name: 'Hồng Hà' } })
    ).id;
    cash = (await prisma.modeOfPayment.create({ data: { name: 'Cash' } })).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('chỉ hoá đơn đã submit; tổng tiền / đã thu / còn nợ trên toàn bộ kết quả', async () => {
    const a = await salesInvoice(c1, 1000, 2);
    await salesInvoice(c2, 500);
    await http()
      .post('/api/sales-invoices')
      .set(as(Role.SALES))
      .send({
        customer_id: c1,
        items: [{ item_id: serviceId, qty: 1, rate: 99 }],
      })
      .expect(201); // Draft — không vào bảng kê
    const pe = await http()
      .post('/api/payment-entries')
      .set(as(Role.SALES))
      .send({
        reference_doctype: 'Sales Invoice',
        reference_id: a,
        mode_of_payment_id: cash,
        paid_amount: 300,
      })
      .expect(201);
    await http()
      .post(`/api/payment-entries/${(pe.body as { id: string }).id}/submit`)
      .set(as(Role.SALES))
      .expect(200);

    const page = await register('sales', '?page_size=1');
    expect(page.total).toBe(2);
    expect(page.data).toHaveLength(1);
    expect(page.totals).toEqual({
      invoice_count: 2,
      grand_total: '1500',
      paid_amount: '300',
      outstanding_amount: '1200',
    });

    const anPhat = await register('sales', `?party_id=${c1}`);
    expect(anPhat.data).toEqual([
      expect.objectContaining({
        party_name: 'An Phát',
        grand_total: '1000',
        paid_amount: '300',
        outstanding_amount: '700',
        status: 'Partly Paid',
        item_count: 2,
      }),
    ]);
  });

  it('lọc theo status, tìm theo tên khách / số hoá đơn, theo ngày', async () => {
    await salesInvoice(c1, 100);
    await salesInvoice(c2, 200);
    expect((await register('sales', '?status=Unpaid')).total).toBe(2);
    expect((await register('sales', '?status=Paid')).total).toBe(0);
    expect((await register('sales', '?q=minh')).data[0].party_name).toBe(
      'Minh Tâm',
    );
    expect((await register('sales', '?q=SINV-0001')).total).toBe(1);
    expect((await register('sales', '?from_date=2999-01-01')).total).toBe(0);
    expect((await register('sales', '?to_date=2000-01-01')).total).toBe(0);
  });

  it('cancel hoá đơn → biến khỏi bảng kê', async () => {
    const id = await salesInvoice(c1, 100);
    await http()
      .post(`/api/sales-invoices/${id}/cancel`)
      .set(as(Role.SALES))
      .expect(200);
    expect((await register('sales')).total).toBe(0);
  });

  it('Purchase Register + phân quyền', async () => {
    const res = await http()
      .post('/api/purchase-invoices')
      .set(as(Role.PURCHASE))
      .send({
        supplier_id: supplier,
        items: [{ item_id: serviceId, qty: 2, rate: 75 }],
      })
      .expect(201);
    await http()
      .post(`/api/purchase-invoices/${(res.body as { id: string }).id}/submit`)
      .set(as(Role.PURCHASE))
      .expect(200);

    const page = await register('purchase', '', Role.PURCHASE);
    expect(page.data[0]).toMatchObject({
      party_name: 'Hồng Hà',
      grand_total: '150',
    });

    await http()
      .get('/api/reports/purchase-register')
      .set(as(Role.SALES))
      .expect(403);
    await http()
      .get('/api/reports/sales-register')
      .set(as(Role.PURCHASE))
      .expect(403);
    await http()
      .get('/api/reports/sales-register')
      .set(as(Role.STOCK))
      .expect(403);
    await register('sales', '', Role.ADMIN);
    await http()
      .get('/api/reports/sales-register?status=Sai')
      .set(as(Role.SALES))
      .expect(400);
  });

  describe('kiểm tra toàn vẹn dữ liệu', () => {
    interface Report {
      ok: boolean;
      checks: string[];
      issues: {
        check: string;
        ref: string;
        expected: string;
        actual: string;
      }[];
    }
    const check = async () =>
      (
        await http()
          .get('/api/reports/integrity')
          .set(as(Role.ADMIN))
          .expect(200)
      ).body as Report;

    it('dữ liệu tạo qua API → khớp hết', async () => {
      const id = await salesInvoice(c1, 1000);
      const pe = await http()
        .post('/api/payment-entries')
        .set(as(Role.SALES))
        .send({
          reference_doctype: 'Sales Invoice',
          reference_id: id,
          mode_of_payment_id: cash,
          paid_amount: 400,
        })
        .expect(201);
      await http()
        .post(`/api/payment-entries/${(pe.body as { id: string }).id}/submit`)
        .set(as(Role.SALES))
        .expect(200);
      const r = await check();
      expect(r.ok).toBe(true);
      expect(r.checks.length).toBeGreaterThanOrEqual(7);
    });

    it('sửa tay DB làm lệch công nợ → phát hiện + báo ADMIN (1 thông báo, không spam)', async () => {
      const id = await salesInvoice(c1, 1000);
      await prisma.salesInvoice.update({
        where: { id },
        data: { outstanding_amount: 999 },
      });
      const r = await check();
      expect(r.ok).toBe(false);
      expect(r.issues).toEqual([
        {
          check: 'Công nợ Sales Invoice = tổng − phiếu thu',
          ref: 'SINV-0001',
          expected: '1000',
          actual: '999',
        },
      ]);

      // Job hằng ngày: có lệch → thông báo DATA_INTEGRITY cho ADMIN, chạy lại không tạo thêm
      const integrity = app.get(IntegrityService);
      await integrity.run(true);
      await integrity.run(true);
      const notes = await prisma.notification.findMany({
        where: { kind: 'DATA_INTEGRITY' },
        include: { user: { select: { email: true } } },
      });
      expect(notes.map((n) => n.user.email)).toEqual(['admin@test.local']);
    });

    it('chỉ ADMIN', async () => {
      for (const role of [Role.SALES, Role.PURCHASE, Role.STOCK]) {
        await http().get('/api/reports/integrity').set(as(role)).expect(403);
      }
    });
  });
});

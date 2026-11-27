import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

const PASSWORD = 'mat-khau-test-123';

type Body = Record<string, unknown>;
interface Invoice {
  id: string;
  name: string;
  status: string;
  outstanding_amount: string;
  grand_total: string;
  items: { id: string }[];
}
interface Payment {
  id: string;
  name: string;
  docstatus: number;
  payment_type: string;
  party_type: string;
  party_id: string;
  party_name: string;
  reference_name: string;
  paid_amount: string;
  mode_of_payment: { name: string };
}
interface Aging {
  rows: {
    party_name: string;
    invoice_count: number;
    outstanding: string;
    range_0_30: string;
    range_31_60: string;
    range_61_plus: string;
  }[];
  total: { outstanding: string; invoice_count: number };
}

describe('Payment (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const token: Partial<Record<Role, string>> = {};
  let serviceId: string;
  let itemId: string;
  let A: string;
  let customer: string;
  let supplier: string;
  let cash: string;
  let bank: string;

  const http = () => request(app.getHttpServer());
  const as = (role: Role) => ({ Authorization: `Bearer ${token[role]}` });
  const call = (
    method: 'post' | 'put' | 'get' | 'delete',
    path: string,
    role: Role,
    body?: Body,
  ) => {
    const req = http()[method](`/api${path}`).set(as(role));
    return body ? req.send(body) : req;
  };

  /** Hoá đơn dịch vụ đã submit (không cần kho). */
  const salesInvoice = async (amount: number, due?: string) => {
    const inv = await call('post', '/sales-invoices', Role.SALES, {
      customer_id: customer,
      ...(due ? { due_date: due } : {}),
      items: [{ item_id: serviceId, qty: 1, rate: amount }],
    }).expect(201);
    const res = await call(
      'post',
      `/sales-invoices/${(inv.body as Invoice).id}/submit`,
      Role.SALES,
    ).expect(200);
    return res.body as Invoice;
  };
  const purchaseInvoice = async (amount: number) => {
    const inv = await call('post', '/purchase-invoices', Role.PURCHASE, {
      supplier_id: supplier,
      items: [{ item_id: serviceId, qty: 1, rate: amount }],
    }).expect(201);
    const res = await call(
      'post',
      `/purchase-invoices/${(inv.body as Invoice).id}/submit`,
      Role.PURCHASE,
    ).expect(200);
    return res.body as Invoice;
  };
  const getInvoice = async (kind: 'sales' | 'purchase', id: string) =>
    (
      await call(
        'get',
        `/${kind}-invoices/${id}`,
        kind === 'sales' ? Role.SALES : Role.PURCHASE,
      ).expect(200)
    ).body as Invoice;

  const createPayment = (role: Role, body: Body) =>
    call('post', '/payment-entries', role, body);
  const receive = async (inv: Invoice, amount?: number, mode = cash) => {
    const pe = await createPayment(Role.SALES, {
      reference_doctype: 'Sales Invoice',
      reference_id: inv.id,
      mode_of_payment_id: mode,
      ...(amount !== undefined ? { paid_amount: amount } : {}),
    }).expect(201);
    const res = await call(
      'post',
      `/payment-entries/${(pe.body as Payment).id}/submit`,
      Role.SALES,
    ).expect(200);
    return res.body as Payment;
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
    const u = await prisma.uom.create({ data: { name: 'Cái' } });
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
    itemId = (
      await prisma.item.create({
        data: {
          item_code: 'SP-1',
          item_name: 'Bút',
          item_group_id: g.id,
          uom_id: u.id,
          standard_buying_rate: 100,
          standard_selling_rate: 150,
        },
      })
    ).id;
    A = (await prisma.warehouse.create({ data: { name: 'Kho A' } })).id;
    customer = (
      await prisma.customer.create({ data: { customer_name: 'KH 1' } })
    ).id;
    supplier = (
      await prisma.supplier.create({ data: { supplier_name: 'NCC 1' } })
    ).id;
    cash = (await prisma.modeOfPayment.create({ data: { name: 'Cash' } })).id;
    bank = (
      await prisma.modeOfPayment.create({ data: { name: 'Bank Transfer' } })
    ).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('phiếu thu', () => {
    it('Draft: PE-0001, loại/đối tác suy từ hoá đơn, bỏ trống tiền = trả hết', async () => {
      const inv = await salesInvoice(1000);
      const res = await createPayment(Role.SALES, {
        reference_doctype: 'Sales Invoice',
        reference_id: inv.id,
        mode_of_payment_id: bank,
        reference_no: 'FT123',
      }).expect(201);
      expect(res.body).toMatchObject({
        name: 'PE-0001',
        docstatus: 0,
        payment_type: 'Receive',
        party_type: 'Customer',
        party_id: customer,
        party_name: 'KH 1',
        reference_name: inv.name,
        paid_amount: '1000',
        mode_of_payment: { name: 'Bank Transfer' },
      });
      // Draft chưa trừ công nợ
      expect((await getInvoice('sales', inv.id)).outstanding_amount).toBe(
        '1000',
      );
    });

    it('trả nhiều lần: Unpaid → Partly Paid → Paid', async () => {
      const inv = await salesInvoice(1000);
      await receive(inv, 400);
      expect(await getInvoice('sales', inv.id)).toMatchObject({
        status: 'Partly Paid',
        outstanding_amount: '600',
      });
      await receive(inv);
      expect(await getInvoice('sales', inv.id)).toMatchObject({
        status: 'Paid',
        outstanding_amount: '0',
      });
    });

    it('vượt số còn nợ → 400; hoá đơn đã trả hết → 409; tiền ≤ 0 → 400', async () => {
      const inv = await salesInvoice(500);
      const body = {
        reference_doctype: 'Sales Invoice',
        reference_id: inv.id,
        mode_of_payment_id: cash,
      };
      await createPayment(Role.SALES, { ...body, paid_amount: 501 }).expect(
        400,
      );
      await createPayment(Role.SALES, { ...body, paid_amount: 0 }).expect(400);
      await receive(inv);
      await createPayment(Role.SALES, body).expect(409);
    });

    it('2 Draft cùng hoá đơn: phiếu sau submit vượt số còn lại → 400', async () => {
      const inv = await salesInvoice(1000);
      const body = {
        reference_doctype: 'Sales Invoice',
        reference_id: inv.id,
        mode_of_payment_id: cash,
        paid_amount: 700,
      };
      const a = (await createPayment(Role.SALES, body).expect(201))
        .body as Payment;
      const b = (await createPayment(Role.SALES, body).expect(201))
        .body as Payment;
      await call('post', `/payment-entries/${a.id}/submit`, Role.SALES).expect(
        200,
      );
      await call('post', `/payment-entries/${b.id}/submit`, Role.SALES).expect(
        400,
      );
    });

    it('2 phiếu submit song song (700 + 700 / nợ 1000) → đúng 1 thành công', async () => {
      const inv = await salesInvoice(1000);
      const body = {
        reference_doctype: 'Sales Invoice',
        reference_id: inv.id,
        mode_of_payment_id: cash,
        paid_amount: 700,
      };
      const a = (await createPayment(Role.SALES, body).expect(201))
        .body as Payment;
      const b = (await createPayment(Role.SALES, body).expect(201))
        .body as Payment;
      const results = await Promise.all([
        call('post', `/payment-entries/${a.id}/submit`, Role.SALES),
        call('post', `/payment-entries/${b.id}/submit`, Role.SALES),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      expect((await getInvoice('sales', inv.id)).outstanding_amount).toBe(
        '300',
      );
    });

    it('cancel phiếu → cộng lại công nợ; hoá đơn có phiếu → không cancel được', async () => {
      const inv = await salesInvoice(1000);
      const pe = await receive(inv, 1000);
      const blocked = await call(
        'post',
        `/sales-invoices/${inv.id}/cancel`,
        Role.SALES,
      ).expect(409);
      expect(JSON.stringify(blocked.body)).toContain(pe.name);

      const cancelled = await call(
        'post',
        `/payment-entries/${pe.id}/cancel`,
        Role.SALES,
      ).expect(200);
      expect((cancelled.body as Payment).docstatus).toBe(2);
      expect(await getInvoice('sales', inv.id)).toMatchObject({
        status: 'Unpaid',
        outstanding_amount: '1000',
      });
      await call('post', `/payment-entries/${pe.id}/cancel`, Role.SALES).expect(
        409,
      );
      await call('post', `/sales-invoices/${inv.id}/cancel`, Role.SALES).expect(
        200,
      );
    });

    it('hoá đơn quá hạn trả một phần vẫn Overdue; trả hết → Paid', async () => {
      const inv = await salesInvoice(1000, '2020-01-01');
      expect(inv.status).toBe('Overdue');
      await receive(inv, 100);
      expect((await getInvoice('sales', inv.id)).status).toBe('Overdue');
      await receive(inv);
      expect((await getInvoice('sales', inv.id)).status).toBe('Paid');
    });

    it('hoá đơn Draft / không tồn tại; sửa, xoá phiếu đã submit → lỗi', async () => {
      const draft = await call('post', '/sales-invoices', Role.SALES, {
        customer_id: customer,
        items: [{ item_id: serviceId, qty: 1, rate: 10 }],
      }).expect(201);
      const body = {
        reference_doctype: 'Sales Invoice',
        mode_of_payment_id: cash,
      };
      await createPayment(Role.SALES, {
        ...body,
        reference_id: (draft.body as Invoice).id,
      }).expect(409);
      await createPayment(Role.SALES, {
        ...body,
        reference_id: '00000000-0000-4000-8000-000000000000',
      }).expect(400);

      const inv = await salesInvoice(100);
      const pe = await receive(inv, 50);
      await call('put', `/payment-entries/${pe.id}`, Role.SALES, {
        ...body,
        reference_id: inv.id,
      }).expect(409);
      await call('delete', `/payment-entries/${pe.id}`, Role.SALES).expect(409);
    });

    it('client không gửi được payment_type / party (field lạ → 400)', async () => {
      const inv = await salesInvoice(100);
      await createPayment(Role.SALES, {
        reference_doctype: 'Sales Invoice',
        reference_id: inv.id,
        mode_of_payment_id: cash,
        payment_type: 'Pay',
      }).expect(400);
    });
  });

  describe('phiếu chi & phân quyền', () => {
    it('phiếu chi cho Purchase Invoice: Pay / Supplier', async () => {
      const inv = await purchaseInvoice(800);
      const pe = await createPayment(Role.PURCHASE, {
        reference_doctype: 'Purchase Invoice',
        reference_id: inv.id,
        mode_of_payment_id: bank,
        paid_amount: 300,
      }).expect(201);
      expect(pe.body).toMatchObject({
        payment_type: 'Pay',
        party_type: 'Supplier',
        party_name: 'NCC 1',
      });
      await call(
        'post',
        `/payment-entries/${(pe.body as Payment).id}/submit`,
        Role.PURCHASE,
      ).expect(200);
      expect(await getInvoice('purchase', inv.id)).toMatchObject({
        status: 'Partly Paid',
        outstanding_amount: '500',
      });
    });

    it('SALES không lập/xem phiếu chi; PURCHASE không lập/xem phiếu thu; STOCK không vào', async () => {
      const sinv = await salesInvoice(100);
      const pinv = await purchaseInvoice(100);
      await createPayment(Role.SALES, {
        reference_doctype: 'Purchase Invoice',
        reference_id: pinv.id,
        mode_of_payment_id: cash,
      }).expect(403);
      await createPayment(Role.PURCHASE, {
        reference_doctype: 'Sales Invoice',
        reference_id: sinv.id,
        mode_of_payment_id: cash,
      }).expect(403);

      const receipt = await receive(sinv, 10);
      await call('get', `/payment-entries/${receipt.id}`, Role.PURCHASE).expect(
        403,
      );
      await call(
        'post',
        `/payment-entries/${receipt.id}/cancel`,
        Role.PURCHASE,
      ).expect(403);
      const purchaseList = await call(
        'get',
        '/payment-entries',
        Role.PURCHASE,
      ).expect(200);
      expect((purchaseList.body as { total: number }).total).toBe(0);
      const adminList = await call(
        'get',
        '/payment-entries',
        Role.ADMIN,
      ).expect(200);
      expect((adminList.body as { total: number }).total).toBe(1);

      await call('get', '/payment-entries', Role.STOCK).expect(403);
    });
  });

  describe('trọn vòng nghiệp vụ', () => {
    it('Order to Cash: SO → DN → SINV → phiếu thu; Procure to Pay: PO → PR → PINV → phiếu chi', async () => {
      // Mua: PO 10 @100 → nhận đủ → hoá đơn → trả tiền
      const po = await call('post', '/purchase-orders', Role.PURCHASE, {
        supplier_id: supplier,
        items: [{ item_id: itemId, warehouse_id: A, qty: 10 }],
      }).expect(201);
      const poId = (po.body as { id: string }).id;
      await call(
        'post',
        `/purchase-orders/${poId}/submit`,
        Role.PURCHASE,
      ).expect(200);
      const pr = await call(
        'post',
        `/purchase-receipts/from-purchase-order/${poId}`,
        Role.PURCHASE,
      ).expect(201);
      const prId = (pr.body as { id: string }).id;
      await call(
        'post',
        `/purchase-receipts/${prId}/submit`,
        Role.PURCHASE,
      ).expect(200);
      const pinv = await call(
        'post',
        `/purchase-invoices/from-purchase-receipt/${prId}`,
        Role.PURCHASE,
      ).expect(201);
      const pinvId = (pinv.body as Invoice).id;
      await call(
        'post',
        `/purchase-invoices/${pinvId}/submit`,
        Role.PURCHASE,
      ).expect(200);
      const pay = await createPayment(Role.PURCHASE, {
        reference_doctype: 'Purchase Invoice',
        reference_id: pinvId,
        mode_of_payment_id: bank,
      }).expect(201);
      await call(
        'post',
        `/payment-entries/${(pay.body as Payment).id}/submit`,
        Role.PURCHASE,
      ).expect(200);
      expect((await getInvoice('purchase', pinvId)).status).toBe('Paid');
      expect(
        (await call('get', `/purchase-orders/${poId}`, Role.PURCHASE)).body,
      ).toMatchObject({
        status: 'Completed',
      });

      // Bán: SO 6 @150 → giao → hoá đơn → thu tiền
      const so = await call('post', '/sales-orders', Role.SALES, {
        customer_id: customer,
        items: [{ item_id: itemId, warehouse_id: A, qty: 6 }],
      }).expect(201);
      const soId = (so.body as { id: string }).id;
      await call('post', `/sales-orders/${soId}/submit`, Role.SALES).expect(
        200,
      );
      const dn = await call(
        'post',
        `/delivery-notes/from-sales-order/${soId}`,
        Role.SALES,
      ).expect(201);
      const dnId = (dn.body as { id: string }).id;
      await call('post', `/delivery-notes/${dnId}/submit`, Role.SALES).expect(
        200,
      );
      const sinv = await call(
        'post',
        `/sales-invoices/from-delivery-note/${dnId}`,
        Role.SALES,
      ).expect(201);
      const sinvBody = (
        await call(
          'post',
          `/sales-invoices/${(sinv.body as Invoice).id}/submit`,
          Role.SALES,
        ).expect(200)
      ).body as Invoice;
      expect(sinvBody.grand_total).toBe('900');
      await receive(sinvBody);
      expect((await getInvoice('sales', sinvBody.id)).status).toBe('Paid');
      expect(
        (await call('get', `/sales-orders/${soId}`, Role.SALES)).body,
      ).toMatchObject({
        status: 'Completed',
      });

      // Kho: nhập 10 @100, xuất 6 → còn 4, giá trị 400
      const bin = await prisma.bin.findFirstOrThrow({
        where: { item_id: itemId },
      });
      expect([bin.actual_qty.toString(), bin.stock_value.toString()]).toEqual([
        '4',
        '400',
      ]);
      // Không còn công nợ
      const ar = (
        await call('get', '/accounts/receivable', Role.SALES).expect(200)
      ).body as Aging;
      const ap = (
        await call('get', '/accounts/payable', Role.PURCHASE).expect(200)
      ).body as Aging;
      expect([ar.total.outstanding, ap.total.outstanding]).toEqual(['0', '0']);
    });
  });

  describe('công nợ & Overdue', () => {
    it('phải thu theo khách + tuổi nợ; phải trả theo NCC; quyền đúng role', async () => {
      await salesInvoice(100); // không hạn, ngày hôm nay → 0–30
      await salesInvoice(200, '2020-01-01'); // > 60 ngày
      const partly = await salesInvoice(1000);
      await receive(partly, 400); // còn 600
      await purchaseInvoice(50);

      const ar = (
        await call('get', '/accounts/receivable', Role.SALES).expect(200)
      ).body as Aging;
      expect(ar.rows).toEqual([
        expect.objectContaining({
          party_name: 'KH 1',
          invoice_count: 3,
          outstanding: '900',
          range_0_30: '700',
          range_31_60: '0',
          range_61_plus: '200',
        }),
      ]);
      const ap = (
        await call('get', '/accounts/payable', Role.PURCHASE).expect(200)
      ).body as Aging;
      expect(ap.total).toMatchObject({ outstanding: '50', invoice_count: 1 });

      await call('get', '/accounts/receivable', Role.PURCHASE).expect(403);
      await call('get', '/accounts/payable', Role.SALES).expect(403);
      await call('get', '/accounts/receivable', Role.ADMIN).expect(200);
    });

    it('refresh-overdue: chuyển hoá đơn quá hạn còn nợ sang Overdue (chỉ ADMIN)', async () => {
      const inv = await salesInvoice(100, '2099-01-01');
      expect(inv.status).toBe('Unpaid');
      // Giả lập hạn đã qua (status chỉ tự tính lại khi có thay đổi)
      await prisma.salesInvoice.update({
        where: { id: inv.id },
        data: { due_date: new Date('2020-01-01T00:00:00Z') },
      });
      await call('post', '/accounts/refresh-overdue', Role.SALES).expect(403);
      const res = await call(
        'post',
        '/accounts/refresh-overdue',
        Role.ADMIN,
      ).expect(200);
      expect(res.body).toEqual({ sales_invoices: 1, purchase_invoices: 0 });
      expect((await getInvoice('sales', inv.id)).status).toBe('Overdue');
    });
  });
});

import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

const PASSWORD = 'mat-khau-test-123';

type Body = Record<string, unknown>;
interface Line {
  id: string;
  item_id: string;
  warehouse_id: string;
  qty: string;
  rate: string;
  amount: string;
  delivered_qty: string;
  billed_qty: string;
  returned_qty: string;
  sales_order_item_id: string | null;
  delivery_note_item_id: string | null;
  return_against_item_id: string | null;
}
interface Doc {
  id: string;
  name: string;
  docstatus: number;
  status: string;
  grand_total: string;
  per_delivered: string;
  per_billed: string;
  per_returned: string;
  outstanding_amount: string;
  is_return: boolean;
  return_against: string | null;
  items: Line[];
}
interface Res {
  status: number;
  body: unknown;
}

describe('Selling (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const token: Partial<Record<Role, string>> = {};
  let itemId: string;
  let serviceId: string;
  let A: string;
  let c1: string;
  let c2: string;

  const http = () => request(app.getHttpServer());
  const as = (role: Role) => ({ Authorization: `Bearer ${token[role]}` });
  const doc = (r: Res) => r.body as Doc;
  const messages = (r: Res) =>
    ([] as string[]).concat((r.body as { message: string | string[] }).message);

  const send = (
    method: 'post' | 'put' | 'get' | 'delete',
    path: string,
    body?: Body,
    role: Role = Role.SALES,
  ) => {
    const req = http()[method](`/api${path}`).set(as(role));
    return body ? req.send(body) : req;
  };
  const action = (resource: string, id: string, act: string, body?: Body) =>
    send('post', `/${resource}/${id}/${act}`, body);
  const get = async (resource: string, id: string) =>
    doc(await send('get', `/${resource}/${id}`).expect(200));

  /** Nhập kho qua Stock Entry (STOCK) để có hàng bán. */
  const stockIn = async (qty: number, rate: number) => {
    const res = await send(
      'post',
      '/stock-entries',
      {
        stock_entry_type: 'Material Receipt',
        items: [{ item_id: itemId, t_warehouse_id: A, qty, basic_rate: rate }],
      },
      Role.STOCK,
    ).expect(201);
    await send(
      'post',
      `/stock-entries/${doc(res).id}/submit`,
      undefined,
      Role.STOCK,
    ).expect(200);
  };
  const createSo = async (items: Body[], customer = c1) =>
    doc(
      await send('post', '/sales-orders', {
        customer_id: customer,
        items,
      }).expect(201),
    );
  const submittedSo = async (qty = 10) => {
    const so = await createSo([{ item_id: itemId, warehouse_id: A, qty }]);
    return doc(await action('sales-orders', so.id, 'submit').expect(200));
  };
  const dnFromSo = async (soId: string) =>
    doc(
      await send('post', `/delivery-notes/from-sales-order/${soId}`).expect(
        201,
      ),
    );
  /** DN từ SO, đổi qty dòng đầu (nếu có), rồi submit. */
  const deliver = async (soId: string, qty?: number) => {
    let dn = await dnFromSo(soId);
    if (qty !== undefined) {
      dn = doc(
        await send('put', `/delivery-notes/${dn.id}`, {
          customer_id: c1,
          items: dn.items.map((l, i) => ({
            item_id: l.item_id,
            warehouse_id: l.warehouse_id,
            qty: i === 0 ? qty : l.qty,
            sales_order_item_id: l.sales_order_item_id,
          })),
        }).expect(200),
      );
    }
    return doc(await action('delivery-notes', dn.id, 'submit').expect(200));
  };
  const invoiceFromDn = async (dnId: string) => {
    const inv = doc(
      await send('post', `/sales-invoices/from-delivery-note/${dnId}`).expect(
        201,
      ),
    );
    return doc(await action('sales-invoices', inv.id, 'submit').expect(200));
  };
  const makeReturn = (dnId: string, lineId: string, qty: number) =>
    action('delivery-notes', dnId, 'make-return', {
      items: [{ return_against_item_id: lineId, qty }],
    });
  const bin = async () => {
    const b = await prisma.bin.findFirst({
      where: { item_id: itemId, warehouse_id: A },
    });
    return {
      qty: b?.actual_qty.toString() ?? '0',
      rate: b?.valuation_rate.toString() ?? '0',
      value: b?.stock_value.toString() ?? '0',
    };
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
    serviceId = (
      await prisma.item.create({
        data: {
          item_code: 'DV-1',
          item_name: 'Lắp đặt',
          item_group_id: g.id,
          uom_id: u.id,
          is_stock_item: false,
        },
      })
    ).id;
    A = (await prisma.warehouse.create({ data: { name: 'Kho A' } })).id;
    c1 = (await prisma.customer.create({ data: { customer_name: 'KH 1' } })).id;
    c2 = (await prisma.customer.create({ data: { customer_name: 'KH 2' } })).id;
    await stockIn(20, 100);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('Sales Order', () => {
    it('tạo Draft: SO-0001, giá mặc định = giá bán chuẩn, amount & grand_total', async () => {
      const so = await createSo([
        { item_id: itemId, warehouse_id: A, qty: 10 },
        { item_id: serviceId, warehouse_id: A, qty: 1, rate: 50 },
      ]);
      expect(so).toMatchObject({
        name: 'SO-0001',
        docstatus: 0,
        status: 'Draft',
        grand_total: '1550',
      });
      expect(so.items[0]).toMatchObject({ rate: '150', amount: '1500' });
    });

    it('submit → To Deliver and Bill; không sửa/xoá/submit lại', async () => {
      const so = await submittedSo();
      expect(so).toMatchObject({ docstatus: 1, status: 'To Deliver and Bill' });
      await send('put', `/sales-orders/${so.id}`, {
        customer_id: c1,
        items: [{ item_id: itemId, warehouse_id: A, qty: 1 }],
      }).expect(409);
      await send('delete', `/sales-orders/${so.id}`).expect(409);
      await action('sales-orders', so.id, 'submit').expect(409);
    });

    it('khách hàng disable → 400; cancel SO chưa có chứng từ sau → Cancelled', async () => {
      await prisma.customer.update({
        where: { id: c2 },
        data: { disabled: true },
      });
      await send('post', '/sales-orders', {
        customer_id: c2,
        items: [{ item_id: itemId, warehouse_id: A, qty: 1 }],
      }).expect(400);
      const so = await submittedSo();
      expect(
        doc(await action('sales-orders', so.id, 'cancel').expect(200)),
      ).toMatchObject({
        docstatus: 2,
        status: 'Cancelled',
      });
    });

    it('close → Closed, chặn tạo DN; reopen → status theo tiến độ', async () => {
      const so = await submittedSo();
      expect(
        doc(await action('sales-orders', so.id, 'close').expect(200)).status,
      ).toBe('Closed');
      await send('post', `/delivery-notes/from-sales-order/${so.id}`).expect(
        409,
      );
      expect(
        doc(await action('sales-orders', so.id, 'reopen').expect(200)).status,
      ).toBe('To Deliver and Bill');
    });
  });

  describe('Delivery Note', () => {
    it('từ SO Draft → 409; từ SO: dòng = phần chưa giao, giá & link theo SO', async () => {
      const draft = await createSo([
        { item_id: itemId, warehouse_id: A, qty: 3 },
      ]);
      await send('post', `/delivery-notes/from-sales-order/${draft.id}`).expect(
        409,
      );
      const so = await submittedSo(10);
      const dn = await dnFromSo(so.id);
      expect(dn).toMatchObject({ name: 'DN-0001', is_return: false });
      expect(dn.items[0]).toMatchObject({
        qty: '10',
        rate: '150',
        sales_order_item_id: so.items[0].id,
      });
    });

    it('giao từng phần: kho −, xuất theo giá vốn (không theo giá bán), SO per_delivered', async () => {
      const so = await submittedSo(10);
      const dn = await deliver(so.id, 6);
      expect(dn.status).toBe('To Bill');
      expect(await bin()).toEqual({ qty: '14', rate: '100', value: '1400' });
      const sle = await prisma.stockLedgerEntry.findFirstOrThrow({
        where: { voucher_id: dn.id },
      });
      expect([
        sle.actual_qty.toString(),
        sle.stock_value_difference.toString(),
      ]).toEqual(['-6', '-600']);

      const after = await get('sales-orders', so.id);
      expect(after).toMatchObject({
        per_delivered: '60',
        status: 'To Deliver and Bill',
      });
      await deliver(so.id);
      expect(await get('sales-orders', so.id)).toMatchObject({
        per_delivered: '100',
        status: 'To Bill',
      });
      await send('post', `/delivery-notes/from-sales-order/${so.id}`).expect(
        409,
      );
    });

    it('giao vượt phần còn lại của SO → 400', async () => {
      const so = await submittedSo(5);
      const dn = doc(
        await send('post', '/delivery-notes', {
          customer_id: c1,
          items: [
            {
              item_id: itemId,
              warehouse_id: A,
              qty: 3,
              sales_order_item_id: so.items[0].id,
            },
            {
              item_id: itemId,
              warehouse_id: A,
              qty: 3,
              sales_order_item_id: so.items[0].id,
            },
          ],
        }).expect(201),
      );
      const res = await action('delivery-notes', dn.id, 'submit').expect(400);
      expect(messages(res).join()).toContain('vượt phần còn lại 5');
      expect((await bin()).qty).toBe('20');
    });

    it('không đủ tồn kho → 400 nêu item/kho, DN vẫn Draft', async () => {
      const so = await submittedSo(25);
      const dn = await dnFromSo(so.id);
      const res = await action('delivery-notes', dn.id, 'submit').expect(400);
      expect(messages(res).join()).toContain('SP-1');
      expect((await get('delivery-notes', dn.id)).docstatus).toBe(0);
      expect((await get('sales-orders', so.id)).items[0].delivered_qty).toBe(
        '0',
      );
    });

    it('link SO của khách khác → 400; DN không qua SO hợp lệ; dịch vụ không ghi sổ', async () => {
      const so = await submittedSo();
      await send('post', '/delivery-notes', {
        customer_id: c2,
        items: [
          {
            item_id: itemId,
            warehouse_id: A,
            qty: 1,
            sales_order_item_id: so.items[0].id,
          },
        ],
      }).expect(400);
      const dn = doc(
        await send('post', '/delivery-notes', {
          customer_id: c2,
          items: [
            { item_id: itemId, warehouse_id: A, qty: 2 },
            { item_id: serviceId, warehouse_id: A, qty: 1, rate: 30 },
          ],
        }).expect(201),
      );
      await action('delivery-notes', dn.id, 'submit').expect(200);
      expect(
        await prisma.stockLedgerEntry.count({ where: { voucher_id: dn.id } }),
      ).toBe(1);
      expect((await bin()).qty).toBe('18');
    });

    it('SO bị đóng sau khi lưu DN Draft → submit 400', async () => {
      const so = await submittedSo();
      const dn = await dnFromSo(so.id);
      await action('sales-orders', so.id, 'close').expect(200);
      const res = await action('delivery-notes', dn.id, 'submit').expect(400);
      expect(messages(res).join()).toContain('đã đóng');
    });

    it('cancel DN → hàng về kho, delivered_qty về 0', async () => {
      const so = await submittedSo(10);
      const dn = await deliver(so.id, 4);
      await action('delivery-notes', dn.id, 'cancel').expect(200);
      expect(await bin()).toEqual({ qty: '20', rate: '100', value: '2000' });
      expect(await get('sales-orders', so.id)).toMatchObject({
        per_delivered: '0',
        status: 'To Deliver and Bill',
      });
    });
  });

  describe('Sales Invoice', () => {
    it('từ DN: giữ link DN + SO; Unpaid, outstanding; DN Completed; SO per_billed', async () => {
      const so = await createSo([
        { item_id: itemId, warehouse_id: A, qty: 10 },
        { item_id: serviceId, warehouse_id: A, qty: 1, rate: 50 },
      ]);
      await action('sales-orders', so.id, 'submit').expect(200);
      const dn = await deliver(so.id, 6);
      const inv = await invoiceFromDn(dn.id);
      expect(inv).toMatchObject({
        name: 'SINV-0001',
        status: 'Unpaid',
        grand_total: '950',
        outstanding_amount: '950',
      });
      expect(inv.items[0].delivery_note_item_id).toBe(dn.items[0].id);
      expect(inv.items[0].sales_order_item_id).toBe(
        dn.items[0].sales_order_item_id,
      );
      expect(await get('delivery-notes', dn.id)).toMatchObject({
        status: 'Completed',
        per_billed: '100',
      });
      expect((await get('sales-orders', so.id)).per_billed).toBe('63.64');
      await send('post', `/sales-invoices/from-delivery-note/${dn.id}`).expect(
        409,
      );
    });

    it('lên hoá đơn vượt → 400; giao + lên HĐ đủ → SO Completed', async () => {
      const so = await submittedSo(5);
      const dn = await deliver(so.id);
      const over = doc(
        await send('post', '/sales-invoices', {
          customer_id: c1,
          items: [
            { item_id: itemId, qty: 6, delivery_note_item_id: dn.items[0].id },
          ],
        }).expect(201),
      );
      await action('sales-invoices', over.id, 'submit').expect(400);
      await invoiceFromDn(dn.id);
      expect((await get('sales-orders', so.id)).status).toBe('Completed');
    });

    it('không qua DN, hạn đã qua → Overdue', async () => {
      const inv = doc(
        await send('post', '/sales-invoices', {
          customer_id: c1,
          due_date: '2020-01-01',
          items: [{ item_id: serviceId, qty: 1, rate: 10 }],
        }).expect(201),
      );
      expect(
        doc(await action('sales-invoices', inv.id, 'submit').expect(200))
          .status,
      ).toBe('Overdue');
    });

    it('chặn cancel ngược chiều; cancel SINV → billed về 0 rồi cancel được DN, SO', async () => {
      const so = await submittedSo(10);
      const dn = await deliver(so.id, 10);
      const inv = await invoiceFromDn(dn.id);
      const blocked = await action('delivery-notes', dn.id, 'cancel').expect(
        409,
      );
      expect(messages(blocked).join()).toContain(inv.name);
      await action('sales-orders', so.id, 'cancel').expect(409);

      expect(
        doc(await action('sales-invoices', inv.id, 'cancel').expect(200)),
      ).toMatchObject({
        status: 'Cancelled',
        outstanding_amount: '0',
      });
      expect(await get('delivery-notes', dn.id)).toMatchObject({
        status: 'To Bill',
        per_billed: '0',
      });
      await action('delivery-notes', dn.id, 'cancel').expect(200);
      await action('sales-orders', so.id, 'cancel').expect(200);
      expect((await bin()).qty).toBe('20');
    });
  });

  describe('khách trả hàng', () => {
    it('tạo phiếu trả: qty âm, giá & kho theo gốc; mặc định trả toàn bộ', async () => {
      const so = await submittedSo(10);
      const dn = await deliver(so.id, 10);
      const all = doc(
        await action('delivery-notes', dn.id, 'make-return').expect(201),
      );
      expect(all).toMatchObject({
        is_return: true,
        return_against: dn.id,
        grand_total: '-1500',
      });
      expect(all.items[0]).toMatchObject({
        qty: '-10',
        rate: '150',
        return_against_item_id: dn.items[0].id,
      });
    });

    it('submit trả: hàng về kho, SO giao ròng giảm + đã trả tăng, status lùi; DN per_returned', async () => {
      const so = await submittedSo(10);
      const dn = await deliver(so.id, 10);
      const ret = doc(await makeReturn(dn.id, dn.items[0].id, 4).expect(201));
      expect(
        doc(await action('delivery-notes', ret.id, 'submit').expect(200))
          .status,
      ).toBe('Return');
      expect((await bin()).qty).toBe('14');
      const after = await get('sales-orders', so.id);
      expect(after.items[0]).toMatchObject({
        delivered_qty: '6',
        returned_qty: '4',
      });
      expect(after).toMatchObject({
        per_delivered: '60',
        status: 'To Deliver and Bill',
      });
      expect((await get('delivery-notes', dn.id)).per_returned).toBe('40');
    });

    it('nhập lại kho theo giá vốn lúc xuất, không theo giá bán hay giá bình quân hiện tại', async () => {
      const so = await submittedSo(10);
      const dn = await deliver(so.id, 10); // xuất 10 @ giá vốn 100, còn 10 @100
      await stockIn(10, 300); // còn 20, bình quân 200
      const ret = doc(await makeReturn(dn.id, dn.items[0].id, 10).expect(201));
      await action('delivery-notes', ret.id, 'submit').expect(200);
      // 20 × 200 + 10 × 100 = 5000 / 30
      expect(await bin()).toEqual({
        qty: '30',
        rate: '166.666667',
        value: '5000',
      });
    });

    it('trả hết → DN gốc Return Issued; trả vượt → 400; sửa / trả từ phiếu trả → 409', async () => {
      const so = await submittedSo(5);
      const dn = await deliver(so.id, 5);
      const r1 = doc(await makeReturn(dn.id, dn.items[0].id, 3).expect(201));
      await action('delivery-notes', r1.id, 'submit').expect(200);
      const r2 = doc(await makeReturn(dn.id, dn.items[0].id, 3).expect(201));
      const res = await action('delivery-notes', r2.id, 'submit').expect(400);
      expect(messages(res).join()).toContain('còn có thể trả 2');
      await send('put', `/delivery-notes/${r2.id}`, {
        customer_id: c1,
        items: [{ item_id: itemId, warehouse_id: A, qty: 1 }],
      }).expect(409);
      await action('delivery-notes', r1.id, 'make-return').expect(409);

      await send('delete', `/delivery-notes/${r2.id}`).expect(204);
      const rest = doc(
        await action('delivery-notes', dn.id, 'make-return').expect(201),
      );
      await action('delivery-notes', rest.id, 'submit').expect(200);
      expect((await get('delivery-notes', dn.id)).status).toBe('Return Issued');
    });

    it('huỷ phiếu trả → hàng xuất lại; đã giao bù rồi → 409; DN gốc có phiếu trả → không cancel', async () => {
      const so = await submittedSo(10);
      const dn = await deliver(so.id, 10);
      const ret = doc(await makeReturn(dn.id, dn.items[0].id, 2).expect(201));
      await action('delivery-notes', ret.id, 'submit').expect(200);
      const blocked = await action('delivery-notes', dn.id, 'cancel').expect(
        409,
      );
      expect(messages(blocked).join()).toContain(ret.name);

      const ret2 = doc(await makeReturn(dn.id, dn.items[0].id, 1).expect(201));
      await action('delivery-notes', ret2.id, 'submit').expect(200);
      await action('delivery-notes', ret2.id, 'cancel').expect(200);
      expect((await bin()).qty).toBe('12');

      await deliver(so.id); // giao bù 2
      expect((await get('sales-orders', so.id)).items[0].delivered_qty).toBe(
        '10',
      );
      await action('delivery-notes', ret.id, 'cancel').expect(409);
    });
  });

  describe('đồng thời & bất biến', () => {
    it('2 DN song song tranh tồn kho (15 + 15, tồn 20) → đúng 1 thành công', async () => {
      const make = async () =>
        doc(
          await send('post', '/delivery-notes', {
            customer_id: c1,
            items: [{ item_id: itemId, warehouse_id: A, qty: 15 }],
          }).expect(201),
        );
      const [a, b] = [await make(), await make()];
      const results = await Promise.all([
        action('delivery-notes', a.id, 'submit'),
        action('delivery-notes', b.id, 'submit'),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      expect((await bin()).qty).toBe('5');
    });

    it('sau cả luồng: Bin = Σ SLE, delivered_qty SO = Σ qty DN submitted', async () => {
      const so = await submittedSo(10);
      const dn1 = await deliver(so.id, 7);
      await invoiceFromDn(dn1.id);
      const ret = doc(await makeReturn(dn1.id, dn1.items[0].id, 2).expect(201));
      await action('delivery-notes', ret.id, 'submit').expect(200);
      await deliver(so.id);

      const sle = await prisma.stockLedgerEntry.aggregate({
        where: { item_id: itemId, is_cancelled: false },
        _sum: { actual_qty: true },
      });
      expect(sle._sum.actual_qty?.toString()).toBe((await bin()).qty);
      const dnQty = await prisma.deliveryNoteItem.aggregate({
        where: {
          sales_order_item_id: so.items[0].id,
          parent: { docstatus: 1 },
        },
        _sum: { qty: true },
      });
      expect((await get('sales-orders', so.id)).items[0].delivered_qty).toBe(
        dnQty._sum.qty?.toString(),
      );
    });
  });

  describe('phân quyền', () => {
    it('STOCK xem SO/DN, không ghi, không vào SINV; PURCHASE không vào Selling', async () => {
      const so = await submittedSo();
      await send('get', `/sales-orders/${so.id}`, undefined, Role.STOCK).expect(
        200,
      );
      await send('get', '/delivery-notes', undefined, Role.STOCK).expect(200);
      await send(
        'post',
        '/sales-orders',
        { customer_id: c1, items: [] },
        Role.STOCK,
      ).expect(403);
      await send(
        'post',
        `/delivery-notes/from-sales-order/${so.id}`,
        undefined,
        Role.STOCK,
      ).expect(403);
      await send('get', '/sales-invoices', undefined, Role.STOCK).expect(403);
      for (const path of [
        '/sales-orders',
        '/delivery-notes',
        '/sales-invoices',
      ]) {
        await send('get', path, undefined, Role.PURCHASE).expect(403);
      }
      await send('get', '/sales-invoices', undefined, Role.ADMIN).expect(200);
    });
  });
});

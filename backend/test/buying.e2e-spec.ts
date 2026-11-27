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
  received_qty: string;
  billed_qty: string;
  returned_qty: string;
  purchase_order_item_id: string | null;
  purchase_receipt_item_id: string | null;
  return_against_item_id: string | null;
}
interface Doc {
  id: string;
  name: string;
  docstatus: number;
  status: string;
  grand_total: string;
  per_received: string;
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

describe('Buying (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const token: Partial<Record<Role, string>> = {};
  let itemId: string;
  let serviceId: string;
  let A: string;
  let s1: string;
  let s2: string;

  const http = () => request(app.getHttpServer());
  const as = (role: Role) => ({ Authorization: `Bearer ${token[role]}` });
  const doc = (r: Res) => r.body as Doc;
  const messages = (r: Res) =>
    ([] as string[]).concat((r.body as { message: string | string[] }).message);

  const send = (
    method: 'post' | 'put' | 'get' | 'delete',
    path: string,
    body?: Body,
    role: Role = Role.PURCHASE,
  ) => {
    const req = http()[method](`/api${path}`).set(as(role));
    return body ? req.send(body) : req;
  };
  const action = (resource: string, id: string, act: string, body?: Body) =>
    send('post', `/${resource}/${id}/${act}`, body);
  const get = async (resource: string, id: string) =>
    doc(await send('get', `/${resource}/${id}`).expect(200));

  const createPo = async (items: Body[], supplier = s1) =>
    doc(
      await send('post', '/purchase-orders', {
        supplier_id: supplier,
        items,
      }).expect(201),
    );
  const submittedPo = async (qty = 10) => {
    const po = await createPo([{ item_id: itemId, warehouse_id: A, qty }]);
    return doc(await action('purchase-orders', po.id, 'submit').expect(200));
  };
  const prFromPo = async (poId: string) =>
    doc(
      await send(
        'post',
        `/purchase-receipts/from-purchase-order/${poId}`,
      ).expect(201),
    );
  /** PR từ PO, đổi qty dòng đầu (nếu có), rồi submit. */
  const receive = async (poId: string, qty?: number) => {
    let pr = await prFromPo(poId);
    if (qty !== undefined) {
      pr = doc(
        await send('put', `/purchase-receipts/${pr.id}`, {
          supplier_id: s1,
          items: pr.items.map((l, i) => ({
            item_id: l.item_id,
            warehouse_id: l.warehouse_id,
            qty: i === 0 ? qty : l.qty,
            purchase_order_item_id: l.purchase_order_item_id,
          })),
        }).expect(200),
      );
    }
    return doc(await action('purchase-receipts', pr.id, 'submit').expect(200));
  };
  const invoiceFromPr = async (prId: string) => {
    const inv = doc(
      await send(
        'post',
        `/purchase-invoices/from-purchase-receipt/${prId}`,
      ).expect(201),
    );
    return doc(await action('purchase-invoices', inv.id, 'submit').expect(200));
  };
  const makeReturn = (prId: string, lineId: string, qty: number) =>
    action('purchase-receipts', prId, 'make-return', {
      items: [{ return_against_item_id: lineId, qty }],
    });
  const stock = async () =>
    (
      await prisma.bin.findFirst({
        where: { item_id: itemId, warehouse_id: A },
      })
    )?.actual_qty.toString() ?? '0';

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
        },
      })
    ).id;
    serviceId = (
      await prisma.item.create({
        data: {
          item_code: 'DV-1',
          item_name: 'Vận chuyển',
          item_group_id: g.id,
          uom_id: u.id,
          is_stock_item: false,
        },
      })
    ).id;
    A = (await prisma.warehouse.create({ data: { name: 'Kho A' } })).id;
    s1 = (await prisma.supplier.create({ data: { supplier_name: 'NCC 1' } }))
      .id;
    s2 = (await prisma.supplier.create({ data: { supplier_name: 'NCC 2' } }))
      .id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('Purchase Order', () => {
    it('tạo Draft: số PO-0001, giá mặc định = giá mua chuẩn, amount & grand_total', async () => {
      const po = await createPo([
        { item_id: itemId, warehouse_id: A, qty: 10 },
        { item_id: serviceId, warehouse_id: A, qty: 2, rate: '25.5' },
      ]);
      expect(po).toMatchObject({
        name: 'PO-0001',
        docstatus: 0,
        status: 'Draft',
        grand_total: '1051',
      });
      expect(
        po.items.map((l) => [
          l.rate,
          (l as unknown as { amount: string }).amount,
        ]),
      ).toEqual([
        ['100', '1000'],
        ['25.5', '51'],
      ]);
    });

    it('submit → To Receive and Bill; không sửa/xoá/submit lại được', async () => {
      const po = await submittedPo();
      expect(po).toMatchObject({
        docstatus: 1,
        status: 'To Receive and Bill',
        per_received: '0',
      });
      await send('put', `/purchase-orders/${po.id}`, {
        supplier_id: s1,
        items: [{ item_id: itemId, warehouse_id: A, qty: 1 }],
      }).expect(409);
      await send('delete', `/purchase-orders/${po.id}`).expect(409);
      await action('purchase-orders', po.id, 'submit').expect(409);
    });

    it('validate: NCC disable, qty 0, item/kho không tồn tại → 400 gom lỗi', async () => {
      await prisma.supplier.update({
        where: { id: s2 },
        data: { disabled: true },
      });
      const res = await send('post', '/purchase-orders', {
        supplier_id: s2,
        items: [
          {
            item_id: itemId,
            warehouse_id: '00000000-0000-4000-8000-000000000000',
            qty: 0,
          },
        ],
      }).expect(400);
      expect(messages(res)).toHaveLength(3);
    });

    it('cancel PO chưa có chứng từ sau → Cancelled', async () => {
      const po = await submittedPo();
      const res = await action('purchase-orders', po.id, 'cancel').expect(200);
      expect(doc(res)).toMatchObject({ docstatus: 2, status: 'Cancelled' });
    });

    it('close → Closed, chặn tạo PR; reopen → status theo tiến độ; close Draft → 409', async () => {
      const po = await submittedPo();
      expect(
        doc(await action('purchase-orders', po.id, 'close').expect(200)).status,
      ).toBe('Closed');
      await send(
        'post',
        `/purchase-receipts/from-purchase-order/${po.id}`,
      ).expect(409);
      await action('purchase-orders', po.id, 'close').expect(409);
      expect(
        doc(await action('purchase-orders', po.id, 'reopen').expect(200))
          .status,
      ).toBe('To Receive and Bill');
      const draft = await createPo([
        { item_id: itemId, warehouse_id: A, qty: 1 },
      ]);
      await action('purchase-orders', draft.id, 'close').expect(409);
    });
  });

  describe('Purchase Receipt', () => {
    it('từ PO Draft → 409; từ PO đã submit: dòng = phần chưa nhận, giữ link + giá PO', async () => {
      const draft = await createPo([
        { item_id: itemId, warehouse_id: A, qty: 3 },
      ]);
      await send(
        'post',
        `/purchase-receipts/from-purchase-order/${draft.id}`,
      ).expect(409);
      const po = await submittedPo(10);
      const pr = await prFromPo(po.id);
      expect(pr).toMatchObject({
        name: 'PR-0001',
        docstatus: 0,
        is_return: false,
      });
      expect(pr.items[0]).toMatchObject({
        qty: '10',
        rate: '100',
        purchase_order_item_id: po.items[0].id,
      });
    });

    it('nhận từng phần: kho +, PO received_qty & per_received, status PR To Bill', async () => {
      const po = await submittedPo(10);
      const pr = await receive(po.id, 6);
      expect(pr.status).toBe('To Bill');
      expect(await stock()).toBe('6');
      const after = await get('purchase-orders', po.id);
      expect(after).toMatchObject({
        per_received: '60',
        status: 'To Receive and Bill',
      });
      expect(after.items[0].received_qty).toBe('6');

      await receive(po.id);
      expect(await get('purchase-orders', po.id)).toMatchObject({
        per_received: '100',
        status: 'To Bill',
      });
      expect(await stock()).toBe('10');
      await send(
        'post',
        `/purchase-receipts/from-purchase-order/${po.id}`,
      ).expect(409);
    });

    it('nhận vượt phần còn lại (kể cả gộp nhiều dòng) → 400, không ghi gì', async () => {
      const po = await submittedPo(10);
      const poLine = po.items[0].id;
      const pr = doc(
        await send('post', '/purchase-receipts', {
          supplier_id: s1,
          items: [
            {
              item_id: itemId,
              warehouse_id: A,
              qty: 6,
              purchase_order_item_id: poLine,
            },
            {
              item_id: itemId,
              warehouse_id: A,
              qty: 5,
              purchase_order_item_id: poLine,
            },
          ],
        }).expect(201),
      );
      const res = await action('purchase-receipts', pr.id, 'submit').expect(
        400,
      );
      expect(messages(res).join()).toContain('vượt phần còn lại 10');
      expect(await stock()).toBe('0');
      expect((await get('purchase-receipts', pr.id)).docstatus).toBe(0);
    });

    it('link PO của NCC khác / item khác → 400', async () => {
      const po = await submittedPo();
      await send('post', '/purchase-receipts', {
        supplier_id: s2,
        items: [
          {
            item_id: itemId,
            warehouse_id: A,
            qty: 1,
            purchase_order_item_id: po.items[0].id,
          },
        ],
      }).expect(400);
      await send('post', '/purchase-receipts', {
        supplier_id: s1,
        items: [
          {
            item_id: serviceId,
            warehouse_id: A,
            qty: 1,
            purchase_order_item_id: po.items[0].id,
          },
        ],
      }).expect(400);
    });

    it('PR không qua PO hợp lệ; item dịch vụ không ghi sổ kho', async () => {
      const pr = doc(
        await send('post', '/purchase-receipts', {
          supplier_id: s1,
          items: [
            { item_id: itemId, warehouse_id: A, qty: 3, rate: 120 },
            { item_id: serviceId, warehouse_id: A, qty: 1, rate: 10 },
          ],
        }).expect(201),
      );
      await action('purchase-receipts', pr.id, 'submit').expect(200);
      expect(
        await prisma.stockLedgerEntry.count({ where: { voucher_id: pr.id } }),
      ).toBe(1);
      const b = await prisma.bin.findFirstOrThrow({
        where: { item_id: itemId },
      });
      expect([b.actual_qty.toString(), b.valuation_rate.toString()]).toEqual([
        '3',
        '120',
      ]);
    });

    it('PO bị đóng sau khi lưu PR Draft → submit 400', async () => {
      const po = await submittedPo();
      const pr = await prFromPo(po.id);
      await action('purchase-orders', po.id, 'close').expect(200);
      const res = await action('purchase-receipts', pr.id, 'submit').expect(
        400,
      );
      expect(messages(res).join()).toContain('đã đóng');
    });

    it('cancel PR → kho & received_qty về như cũ; hàng đã xuất → 400', async () => {
      const po = await submittedPo(10);
      const pr = await receive(po.id, 4);
      await action('purchase-receipts', pr.id, 'cancel').expect(200);
      expect(await stock()).toBe('0');
      expect(await get('purchase-orders', po.id)).toMatchObject({
        per_received: '0',
        status: 'To Receive and Bill',
      });

      const pr2 = await receive(po.id, 2);
      // Xuất hết hàng bằng Stock Entry → huỷ phiếu nhập sẽ âm kho
      const ste = await http()
        .post('/api/stock-entries')
        .set(as(Role.STOCK))
        .send({
          stock_entry_type: 'Material Issue',
          items: [{ item_id: itemId, s_warehouse_id: A, qty: 2 }],
        })
        .expect(201);
      await http()
        .post(`/api/stock-entries/${(ste.body as Doc).id}/submit`)
        .set(as(Role.STOCK))
        .expect(200);
      await action('purchase-receipts', pr2.id, 'cancel').expect(400);
    });
  });

  describe('Purchase Invoice', () => {
    it('từ PR: giữ link PR + PO; submit → Unpaid, outstanding, PR Completed, PO per_billed', async () => {
      const po = await createPo([
        { item_id: itemId, warehouse_id: A, qty: 10 },
        { item_id: serviceId, warehouse_id: A, qty: 1, rate: 50 },
      ]);
      await action('purchase-orders', po.id, 'submit').expect(200);
      const pr = await receive(po.id, 6);
      const inv = await invoiceFromPr(pr.id);
      expect(inv).toMatchObject({
        name: 'PINV-0001',
        status: 'Unpaid',
        grand_total: '650',
        outstanding_amount: '650',
      });
      expect(inv.items[0].purchase_receipt_item_id).toBe(pr.items[0].id);
      expect(inv.items[0].purchase_order_item_id).toBe(
        pr.items[0].purchase_order_item_id,
      );

      expect(await get('purchase-receipts', pr.id)).toMatchObject({
        status: 'Completed',
        per_billed: '100',
      });
      // PO: đã lên HĐ 6/10 + 1/1 = 7/11
      expect((await get('purchase-orders', po.id)).per_billed).toBe('63.64');
      await send(
        'post',
        `/purchase-invoices/from-purchase-receipt/${pr.id}`,
      ).expect(409);
    });

    it('lên hoá đơn vượt phần chưa lên → 400', async () => {
      const po = await submittedPo(5);
      const pr = await receive(po.id);
      const inv = doc(
        await send('post', '/purchase-invoices', {
          supplier_id: s1,
          items: [
            {
              item_id: itemId,
              qty: 6,
              purchase_receipt_item_id: pr.items[0].id,
            },
          ],
        }).expect(201),
      );
      await action('purchase-invoices', inv.id, 'submit').expect(400);
    });

    it('nhận đủ + lên HĐ đủ → PO Completed; lên HĐ trước khi nhận hết → To Receive', async () => {
      const po = await submittedPo(10);
      const pr = await receive(po.id, 10);
      await invoiceFromPr(pr.id);
      expect((await get('purchase-orders', po.id)).status).toBe('Completed');

      const po2 = await submittedPo(10);
      const pr2 = await receive(po2.id, 4);
      await invoiceFromPr(pr2.id);
      const after = await get('purchase-orders', po2.id);
      expect(after).toMatchObject({
        per_received: '40',
        per_billed: '40',
        status: 'To Receive and Bill',
      });
    });

    it('không qua PR, hạn đã qua → Overdue', async () => {
      const inv = doc(
        await send('post', '/purchase-invoices', {
          supplier_id: s1,
          due_date: '2020-01-01',
          items: [{ item_id: serviceId, qty: 1, rate: 10 }],
        }).expect(201),
      );
      expect(
        doc(await action('purchase-invoices', inv.id, 'submit').expect(200))
          .status,
      ).toBe('Overdue');
    });

    it('chặn cancel ngược chiều: PR có PINV, PO có PR → 409; cancel PINV → billed về 0', async () => {
      const po = await submittedPo(10);
      const pr = await receive(po.id, 10);
      const inv = await invoiceFromPr(pr.id);
      const blocked = await action('purchase-receipts', pr.id, 'cancel').expect(
        409,
      );
      expect(messages(blocked).join()).toContain(inv.name);
      await action('purchase-orders', po.id, 'cancel').expect(409);

      const cancelled = doc(
        await action('purchase-invoices', inv.id, 'cancel').expect(200),
      );
      expect(cancelled).toMatchObject({
        status: 'Cancelled',
        outstanding_amount: '0',
      });
      expect(await get('purchase-receipts', pr.id)).toMatchObject({
        status: 'To Bill',
        per_billed: '0',
      });
      expect((await get('purchase-orders', po.id)).status).toBe('To Bill');
      await action('purchase-receipts', pr.id, 'cancel').expect(200);
      await action('purchase-orders', po.id, 'cancel').expect(200);
    });

    it('PINV từ PO đã đóng → submit 400', async () => {
      const po = await submittedPo(10);
      const pr = await receive(po.id, 5);
      const inv = doc(
        await send(
          'post',
          `/purchase-invoices/from-purchase-receipt/${pr.id}`,
        ).expect(201),
      );
      await action('purchase-orders', po.id, 'close').expect(200);
      await action('purchase-invoices', inv.id, 'submit').expect(400);
    });
  });

  describe('trả hàng mua', () => {
    it('tạo phiếu trả: qty âm, giá & kho theo gốc; mặc định = toàn bộ phần còn lại', async () => {
      const po = await submittedPo(10);
      const pr = await receive(po.id, 10);
      const all = doc(
        await action('purchase-receipts', pr.id, 'make-return').expect(201),
      );
      expect(all).toMatchObject({
        is_return: true,
        return_against: pr.id,
        grand_total: '-1000',
      });
      expect(all.items[0]).toMatchObject({
        qty: '-10',
        rate: '100',
        return_against_item_id: pr.items[0].id,
      });
      await send('delete', `/purchase-receipts/${all.id}`).expect(204);
    });

    it('submit trả: xuất kho, PO nhận ròng giảm + đã trả tăng, status lùi; PR gốc per_returned', async () => {
      const po = await submittedPo(10);
      const pr = await receive(po.id, 10);
      const ret = doc(await makeReturn(pr.id, pr.items[0].id, 4).expect(201));
      const done = doc(
        await action('purchase-receipts', ret.id, 'submit').expect(200),
      );
      expect(done.status).toBe('Return');
      expect(await stock()).toBe('6');

      const after = await get('purchase-orders', po.id);
      expect(after.items[0]).toMatchObject({
        received_qty: '6',
        returned_qty: '4',
      });
      expect(after).toMatchObject({
        per_received: '60',
        status: 'To Receive and Bill',
      });
      expect(await get('purchase-receipts', pr.id)).toMatchObject({
        per_returned: '40',
        status: 'To Bill',
      });
    });

    it('trả hết → PR gốc Return Issued', async () => {
      const po = await submittedPo(5);
      const pr = await receive(po.id, 5);
      const ret = doc(
        await action('purchase-receipts', pr.id, 'make-return').expect(201),
      );
      await action('purchase-receipts', ret.id, 'submit').expect(200);
      expect((await get('purchase-receipts', pr.id)).status).toBe(
        'Return Issued',
      );
      await action('purchase-receipts', pr.id, 'make-return').expect(409);
    });

    it('xuất trả theo giá nhập gốc (không theo giá bình quân)', async () => {
      const po = await createPo([
        { item_id: itemId, warehouse_id: A, qty: 10, rate: 100 },
      ]);
      await action('purchase-orders', po.id, 'submit').expect(200);
      const pr = await receive(po.id, 10);
      // Nhập thêm 10 @200 ngoài PO → bình quân 150
      const other = doc(
        await send('post', '/purchase-receipts', {
          supplier_id: s1,
          items: [{ item_id: itemId, warehouse_id: A, qty: 10, rate: 200 }],
        }).expect(201),
      );
      await action('purchase-receipts', other.id, 'submit').expect(200);
      const ret = doc(await makeReturn(pr.id, pr.items[0].id, 10).expect(201));
      await action('purchase-receipts', ret.id, 'submit').expect(200);
      // Còn 10 hàng giá 200: 3000 − 10 × 100 = 2000 / 10
      const b = await prisma.bin.findFirstOrThrow({
        where: { item_id: itemId },
      });
      expect([
        b.actual_qty.toString(),
        b.valuation_rate.toString(),
        b.stock_value.toString(),
      ]).toEqual(['10', '200', '2000']);
    });

    it('trả vượt → 400; sửa phiếu trả → 409; trả từ phiếu trả → 409', async () => {
      const po = await submittedPo(5);
      const pr = await receive(po.id, 5);
      const r1 = doc(await makeReturn(pr.id, pr.items[0].id, 3).expect(201));
      await action('purchase-receipts', r1.id, 'submit').expect(200);
      const r2 = doc(await makeReturn(pr.id, pr.items[0].id, 3).expect(201));
      const res = await action('purchase-receipts', r2.id, 'submit').expect(
        400,
      );
      expect(messages(res).join()).toContain('còn có thể trả 2');
      await send('put', `/purchase-receipts/${r2.id}`, {
        supplier_id: s1,
        items: [{ item_id: itemId, warehouse_id: A, qty: 1 }],
      }).expect(409);
      await action('purchase-receipts', r1.id, 'make-return').expect(409);
    });

    it('huỷ phiếu trả → hoàn lại; nhưng đã nhận bù rồi thì → 409', async () => {
      const po = await submittedPo(10);
      const pr = await receive(po.id, 10);
      const ret = doc(await makeReturn(pr.id, pr.items[0].id, 2).expect(201));
      await action('purchase-receipts', ret.id, 'submit').expect(200);

      await receive(po.id); // nhận bù 2
      expect((await get('purchase-orders', po.id)).items[0].received_qty).toBe(
        '10',
      );
      await action('purchase-receipts', ret.id, 'cancel').expect(409);

      const ret2 = doc(await makeReturn(pr.id, pr.items[0].id, 1).expect(201));
      await action('purchase-receipts', ret2.id, 'submit').expect(200);
      await action('purchase-receipts', ret2.id, 'cancel').expect(200);
      expect((await get('purchase-orders', po.id)).items[0]).toMatchObject({
        received_qty: '10',
        returned_qty: '2',
      });
      expect(await stock()).toBe('10');
    });

    it('PR gốc có phiếu trả submitted → không cancel được', async () => {
      const po = await submittedPo(5);
      const pr = await receive(po.id, 5);
      const ret = doc(await makeReturn(pr.id, pr.items[0].id, 1).expect(201));
      await action('purchase-receipts', ret.id, 'submit').expect(200);
      const res = await action('purchase-receipts', pr.id, 'cancel').expect(
        409,
      );
      expect(messages(res).join()).toContain(ret.name);
    });
  });

  describe('đồng thời & bất biến', () => {
    it('2 PR song song nhận cùng dòng PO (6 + 6, đặt 10) → đúng 1 thành công', async () => {
      const po = await submittedPo(10);
      const line = po.items[0].id;
      const make = async () =>
        doc(
          await send('post', '/purchase-receipts', {
            supplier_id: s1,
            items: [
              {
                item_id: itemId,
                warehouse_id: A,
                qty: 6,
                purchase_order_item_id: line,
              },
            ],
          }).expect(201),
        );
      const [a, b] = [await make(), await make()];
      const results = await Promise.all([
        action('purchase-receipts', a.id, 'submit'),
        action('purchase-receipts', b.id, 'submit'),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      expect((await get('purchase-orders', po.id)).items[0].received_qty).toBe(
        '6',
      );
    });

    it('sau cả luồng: Bin = Σ SLE, received_qty PO = Σ qty PR submitted', async () => {
      const po = await submittedPo(10);
      const pr1 = await receive(po.id, 7);
      await invoiceFromPr(pr1.id);
      const ret = doc(await makeReturn(pr1.id, pr1.items[0].id, 2).expect(201));
      await action('purchase-receipts', ret.id, 'submit').expect(200);
      await receive(po.id);

      const sle = await prisma.stockLedgerEntry.aggregate({
        where: { item_id: itemId, is_cancelled: false },
        _sum: { actual_qty: true },
      });
      expect(sle._sum.actual_qty?.toString()).toBe(await stock());
      const prQty = await prisma.purchaseReceiptItem.aggregate({
        where: {
          purchase_order_item_id: po.items[0].id,
          parent: { docstatus: 1 },
        },
        _sum: { qty: true },
      });
      expect((await get('purchase-orders', po.id)).items[0].received_qty).toBe(
        prQty._sum.qty?.toString(),
      );
    });
  });

  describe('phân quyền', () => {
    it('STOCK xem PO/PR, không ghi; không vào PINV. SALES không vào Buying', async () => {
      const po = await submittedPo();
      await send(
        'get',
        `/purchase-orders/${po.id}`,
        undefined,
        Role.STOCK,
      ).expect(200);
      await send('get', '/purchase-receipts', undefined, Role.STOCK).expect(
        200,
      );
      await send(
        'post',
        '/purchase-orders',
        { supplier_id: s1, items: [] },
        Role.STOCK,
      ).expect(403);
      await send(
        'post',
        `/purchase-orders/${po.id}/cancel`,
        undefined,
        Role.STOCK,
      ).expect(403);
      await send(
        'post',
        `/purchase-receipts/from-purchase-order/${po.id}`,
        undefined,
        Role.STOCK,
      ).expect(403);
      await send('get', '/purchase-invoices', undefined, Role.STOCK).expect(
        403,
      );
      for (const path of [
        '/purchase-orders',
        '/purchase-receipts',
        '/purchase-invoices',
      ]) {
        await send('get', path, undefined, Role.SALES).expect(403);
      }
      await send('get', '/purchase-invoices', undefined, Role.ADMIN).expect(
        200,
      );
    });
  });
});

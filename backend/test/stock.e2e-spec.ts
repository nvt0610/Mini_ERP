import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { businessDateString } from '../src/common/time';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

const PASSWORD = 'mat-khau-test-123';

type Body = Record<string, unknown>;
interface Line {
  id: string;
  basic_rate: string;
  qty: string;
}
interface Entry {
  id: string;
  name: string;
  docstatus: number;
  items: Line[];
}
interface Bin {
  warehouse_id: string;
  actual_qty: string;
  valuation_rate: string;
  stock_value: string;
}
interface Sle {
  voucher_id: string;
  warehouse_id: string;
  actual_qty: string;
}

describe('Stock (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const token: Partial<Record<Role, string>> = {};
  let itemId: string;
  let serviceItemId: string;
  let A: string;
  let B: string;

  const http = () => request(app.getHttpServer());
  const as = (role: Role) => ({ Authorization: `Bearer ${token[role]}` });

  const createEntry = async (type: string, items: Body[]) => {
    const res = await http()
      .post('/api/stock-entries')
      .set(as(Role.STOCK))
      .send({ stock_entry_type: type, items })
      .expect(201);
    return res.body as Entry;
  };
  const submit = (id: string) =>
    http().post(`/api/stock-entries/${id}/submit`).set(as(Role.STOCK));
  const cancel = (id: string) =>
    http().post(`/api/stock-entries/${id}/cancel`).set(as(Role.STOCK));

  /** Tạo + submit, trả chứng từ đã submit. */
  const post = async (type: string, items: Body[]) => {
    const e = await createEntry(type, items);
    const res = await submit(e.id).expect(200);
    return res.body as Entry;
  };
  const receipt = (wh: string, qty: number | string, rate?: number | string) =>
    post('Material Receipt', [
      { item_id: itemId, t_warehouse_id: wh, qty, basic_rate: rate },
    ]);
  const issue = (wh: string, qty: number | string) =>
    post('Material Issue', [{ item_id: itemId, s_warehouse_id: wh, qty }]);

  const bin = async (wh: string) => {
    const res = await http()
      .get(`/api/stock/balance?item_id=${itemId}&warehouse_id=${wh}`)
      .set(as(Role.SALES))
      .expect(200);
    const bins = (res.body as { data: Bin[] }).data;
    if (!bins[0]) return undefined;
    const { actual_qty, valuation_rate, stock_value } = bins[0];
    return { actual_qty, valuation_rate, stock_value };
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
          standard_buying_rate: 90,
        },
      })
    ).id;
    serviceItemId = (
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
    B = (await prisma.warehouse.create({ data: { name: 'Kho B' } })).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('vòng đời chứng từ', () => {
    it('Draft cấp số STE-0001, STE-0002… và chưa đổi tồn', async () => {
      const e1 = await createEntry('Material Receipt', [
        { item_id: itemId, t_warehouse_id: A, qty: 10, basic_rate: 100 },
      ]);
      const e2 = await createEntry('Material Receipt', [
        { item_id: itemId, t_warehouse_id: A, qty: 1 },
      ]);
      expect([e1.name, e2.name]).toEqual(['STE-0001', 'STE-0002']);
      expect(e1.docstatus).toBe(0);
      expect(e1.stock_entry_type).toBe('Material Receipt');
      expect(await bin(A)).toBeUndefined();
    });

    it('10 Draft tạo song song → 10 số khác nhau', async () => {
      const entries = await Promise.all(
        Array.from({ length: 10 }, () =>
          createEntry('Material Receipt', [
            { item_id: itemId, t_warehouse_id: A, qty: 1 },
          ]),
        ),
      );
      expect(new Set(entries.map((e) => e.name)).size).toBe(10);
    });

    it('sửa (PUT) và xoá được Draft', async () => {
      const e = await createEntry('Material Receipt', [
        { item_id: itemId, t_warehouse_id: A, qty: 1 },
      ]);
      const res = await http()
        .put(`/api/stock-entries/${e.id}`)
        .set(as(Role.STOCK))
        .send({
          stock_entry_type: 'Material Transfer',
          items: [
            { item_id: itemId, s_warehouse_id: A, t_warehouse_id: B, qty: 2 },
          ],
        })
        .expect(200);
      expect(res.body).toMatchObject({
        name: e.name,
        stock_entry_type: 'Material Transfer',
        items: [{ qty: '2' }],
      });
      await http()
        .delete(`/api/stock-entries/${e.id}`)
        .set(as(Role.STOCK))
        .expect(204);
      await http()
        .get(`/api/stock-entries/${e.id}`)
        .set(as(Role.STOCK))
        .expect(404);
    });

    it('đã submit: không sửa, không xoá, không submit lại; cancel 2 lần → 409', async () => {
      const e = await receipt(A, 5, 100);
      const body = {
        stock_entry_type: 'Material Receipt',
        items: [{ item_id: itemId, t_warehouse_id: A, qty: 1 }],
      };
      await http()
        .put(`/api/stock-entries/${e.id}`)
        .set(as(Role.STOCK))
        .send(body)
        .expect(409);
      await http()
        .delete(`/api/stock-entries/${e.id}`)
        .set(as(Role.STOCK))
        .expect(409);
      await submit(e.id).expect(409);
      await cancel(e.id).expect(200);
      await cancel(e.id).expect(409);
    });

    it('cancel Draft → 409', async () => {
      const e = await createEntry('Material Receipt', [
        { item_id: itemId, t_warehouse_id: A, qty: 1 },
      ]);
      await cancel(e.id).expect(409);
    });
  });

  describe('giá vốn Moving Average', () => {
    it('nhập 10 @100 + 10 @200 → 150; xuất 5 giữ giá 150, ghi giá vốn vào basic_rate', async () => {
      await receipt(A, 10, 100);
      await receipt(A, 10, '200');
      expect(await bin(A)).toEqual({
        actual_qty: '20',
        valuation_rate: '150',
        stock_value: '3000',
      });

      const out = await issue(A, 5);
      expect(out.items[0].basic_rate).toBe('150');
      expect(await bin(A)).toEqual({
        actual_qty: '15',
        valuation_rate: '150',
        stock_value: '2250',
      });
    });

    it('receipt bỏ trống basic_rate → lấy giá mua chuẩn của item', async () => {
      const e = await receipt(A, 2);
      expect(e.items[0].basic_rate).toBe('90');
      expect((await bin(A))?.valuation_rate).toBe('90');
    });

    it('xuất hết → giá trị 0, giữ giá bình quân', async () => {
      await receipt(A, 4, 25);
      await issue(A, 4);
      expect(await bin(A)).toEqual({
        actual_qty: '0',
        valuation_rate: '25',
        stock_value: '0',
      });
    });

    it('chuyển kho: kho đích nhận đúng giá vốn kho nguồn', async () => {
      await receipt(A, 10, 100);
      await receipt(A, 10, 200);
      await receipt(B, 10, 300);
      const t = await post('Material Transfer', [
        { item_id: itemId, s_warehouse_id: A, t_warehouse_id: B, qty: 10 },
      ]);
      expect(t.items[0].basic_rate).toBe('150');
      expect(await bin(A)).toMatchObject({ actual_qty: '10' });
      // B: 10 @300 + 10 @150 = 4500 / 20 = 225
      expect(await bin(B)).toEqual({
        actual_qty: '20',
        valuation_rate: '225',
        stock_value: '4500',
      });
    });
  });

  describe('chặn tồn âm & đồng thời', () => {
    it('xuất vượt tồn → 400 nêu item/kho; Draft giữ nguyên; không có SLE nào', async () => {
      await receipt(A, 5, 100);
      const e = await createEntry('Material Issue', [
        { item_id: itemId, s_warehouse_id: A, qty: 6 },
      ]);
      const res = await submit(e.id).expect(400);
      expect((res.body as { message: string }).message).toContain('SP-1');
      expect((res.body as { message: string }).message).toContain('Kho A');

      const after = await http()
        .get(`/api/stock-entries/${e.id}`)
        .set(as(Role.STOCK));
      expect((after.body as Entry).docstatus).toBe(0);
      expect(await bin(A)).toMatchObject({ actual_qty: '5' });
      expect(
        await prisma.stockLedgerEntry.count({ where: { voucher_id: e.id } }),
      ).toBe(0);
    });

    it('nhiều dòng: dòng sau lỗi → dòng trước cũng không được ghi (1 transaction)', async () => {
      await receipt(A, 5, 100);
      const e = await createEntry('Material Issue', [
        { item_id: itemId, s_warehouse_id: A, qty: 3 },
        { item_id: itemId, s_warehouse_id: A, qty: 3 },
      ]);
      await submit(e.id).expect(400);
      expect(await bin(A)).toMatchObject({ actual_qty: '5' });
    });

    it('2 lệnh xuất song song (7 + 7, tồn 10) → đúng 1 thành công, tồn 3', async () => {
      await receipt(A, 10, 100);
      const [e1, e2] = await Promise.all([
        createEntry('Material Issue', [
          { item_id: itemId, s_warehouse_id: A, qty: 7 },
        ]),
        createEntry('Material Issue', [
          { item_id: itemId, s_warehouse_id: A, qty: 7 },
        ]),
      ]);
      const results = await Promise.all([submit(e1.id), submit(e2.id)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      expect(await bin(A)).toMatchObject({ actual_qty: '3' });
    });

    it('2 lệnh chuyển ngược chiều song song (A→B, B→A) → không deadlock', async () => {
      await receipt(A, 10, 100);
      await receipt(B, 10, 100);
      const [e1, e2] = await Promise.all([
        createEntry('Material Transfer', [
          { item_id: itemId, s_warehouse_id: A, t_warehouse_id: B, qty: 3 },
        ]),
        createEntry('Material Transfer', [
          { item_id: itemId, s_warehouse_id: B, t_warehouse_id: A, qty: 4 },
        ]),
      ]);
      const results = await Promise.all([submit(e1.id), submit(e2.id)]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(await bin(A)).toMatchObject({ actual_qty: '11' });
      expect(await bin(B)).toMatchObject({ actual_qty: '9' });
    });
  });

  describe('cancel', () => {
    it('cancel receipt → Bin về đúng như trước; SLE gốc + đảo ngược đều is_cancelled', async () => {
      await receipt(A, 10, 100);
      const before = await bin(A);
      const e = await receipt(A, 5, 250);
      await cancel(e.id).expect(200);
      expect(await bin(A)).toEqual(before);

      const sles = await prisma.stockLedgerEntry.findMany({
        where: { voucher_id: e.id },
      });
      expect(sles).toHaveLength(2);
      expect(sles.every((s) => s.is_cancelled)).toBe(true);
      expect(sles.map((s) => s.actual_qty.toString()).sort()).toEqual([
        '-5',
        '5',
      ]);
    });

    it('cancel transfer → cả 2 kho về như cũ', async () => {
      await receipt(A, 10, 100);
      const t = await post('Material Transfer', [
        { item_id: itemId, s_warehouse_id: A, t_warehouse_id: B, qty: 4 },
      ]);
      await cancel(t.id).expect(200);
      expect(await bin(A)).toEqual({
        actual_qty: '10',
        valuation_rate: '100',
        stock_value: '1000',
      });
      expect(await bin(B)).toMatchObject({
        actual_qty: '0',
        stock_value: '0',
      });
    });

    it('cancel receipt khi hàng đã xuất → 400, vẫn Submitted', async () => {
      const r = await receipt(A, 5, 100);
      await issue(A, 3);
      await cancel(r.id).expect(400);
      const after = await http()
        .get(`/api/stock-entries/${r.id}`)
        .set(as(Role.STOCK));
      expect((after.body as Entry).docstatus).toBe(1);
      expect(await bin(A)).toMatchObject({ actual_qty: '2' });
    });
  });

  describe('báo cáo & bất biến', () => {
    it('Bin = Σ SLE còn hiệu lực; ledger ẩn SLE đã huỷ', async () => {
      await receipt(A, 10, 100);
      await issue(A, 2);
      await post('Material Transfer', [
        { item_id: itemId, s_warehouse_id: A, t_warehouse_id: B, qty: 3 },
      ]);
      const cancelled = await receipt(B, 4, 120);
      await cancel(cancelled.id).expect(200);

      const led = await http()
        .get(`/api/stock/ledger?item_id=${itemId}&page_size=100`)
        .set(as(Role.STOCK))
        .expect(200);
      const rows = (led.body as { data: Sle[] }).data;
      expect(rows.some((r) => r.voucher_id === cancelled.id)).toBe(false);

      const sum: Record<string, number> = {};
      for (const r of rows) {
        sum[r.warehouse_id] = (sum[r.warehouse_id] ?? 0) + Number(r.actual_qty);
      }
      expect(sum).toEqual({ [A]: 5, [B]: 3 });
      expect(await bin(A)).toMatchObject({ actual_qty: '5' });
      expect(await bin(B)).toMatchObject({ actual_qty: '3' });
    });

    it('ledger lọc theo chứng từ và ngày; balance lọc in_stock, tìm q', async () => {
      const r = await receipt(A, 3, 100);
      await receipt(B, 1, 100);
      await issue(B, 1);

      const byVoucher = await http()
        .get(`/api/stock/ledger?voucher_id=${r.id}`)
        .set(as(Role.STOCK));
      expect((byVoucher.body as { total: number }).total).toBe(1);

      const today = businessDateString(); // ngày theo giờ VN, giống server
      const byDate = await http()
        .get(`/api/stock/ledger?from_date=2000-01-01&to_date=${today}`)
        .set(as(Role.STOCK));
      // 2 phiếu nhập + 1 phiếu xuất = 3 dòng sổ kho
      expect((byDate.body as { total: number }).total).toBe(3);
      const future = await http()
        .get('/api/stock/ledger?from_date=2999-01-01')
        .set(as(Role.STOCK));
      expect((future.body as { total: number }).total).toBe(0);

      const inStock = await http()
        .get('/api/stock/balance?in_stock=true&q=sp-1')
        .set(as(Role.PURCHASE));
      expect((inStock.body as { data: Bin[] }).data).toHaveLength(1);
    });
  });

  describe('validate & phân quyền', () => {
    it('gom mọi lỗi dòng: hàng không tồn kho, kho trùng, qty 0', async () => {
      const res = await http()
        .post('/api/stock-entries')
        .set(as(Role.STOCK))
        .send({
          stock_entry_type: 'Material Transfer',
          items: [
            {
              item_id: serviceItemId,
              s_warehouse_id: A,
              t_warehouse_id: A,
              qty: 0,
            },
          ],
        })
        .expect(400);
      expect((res.body as { message: string[] }).message).toHaveLength(3);
    });

    it.each([
      ['Material Receipt', { s_warehouse_id: 'A' }],
      ['Material Issue', { t_warehouse_id: 'B' }],
      ['Material Transfer', { s_warehouse_id: 'A' }],
    ])('%s sai kho → 400', async (type, wh) => {
      const line = Object.fromEntries(
        Object.entries(wh).map(([k, v]) => [k, v === 'A' ? A : B]),
      );
      await http()
        .post('/api/stock-entries')
        .set(as(Role.STOCK))
        .send({
          stock_entry_type: type,
          items: [{ item_id: itemId, qty: 1, ...line }],
        })
        .expect(400);
    });

    it('items rỗng, loại sai, ngày sai → 400', async () => {
      const send = (body: Body) =>
        http().post('/api/stock-entries').set(as(Role.STOCK)).send(body);
      await send({ stock_entry_type: 'Material Receipt', items: [] }).expect(
        400,
      );
      await send({
        stock_entry_type: 'NHAP',
        items: [{ item_id: itemId, t_warehouse_id: A, qty: 1 }],
      }).expect(400);
      await send({
        stock_entry_type: 'Material Receipt',
        posting_date: '27/11/2026',
        items: [{ item_id: itemId, t_warehouse_id: A, qty: 1 }],
      }).expect(400);
    });

    it('item/kho bị disable sau khi lưu Draft → submit 400', async () => {
      const e = await createEntry('Material Receipt', [
        { item_id: itemId, t_warehouse_id: A, qty: 1 },
      ]);
      await prisma.warehouse.update({
        where: { id: A },
        data: { disabled: true },
      });
      await submit(e.id).expect(400);
    });

    it('SALES/PURCHASE: không vào được Stock Entry, ledger; xem được balance', async () => {
      for (const role of [Role.SALES, Role.PURCHASE]) {
        await http().get('/api/stock-entries').set(as(role)).expect(403);
        await http()
          .post('/api/stock-entries')
          .set(as(role))
          .send({ stock_entry_type: 'Material Receipt', items: [] })
          .expect(403);
        await http().get('/api/stock/ledger').set(as(role)).expect(403);
        await http().get('/api/stock/balance').set(as(role)).expect(200);
      }
      await http().get('/api/stock-entries').set(as(Role.ADMIN)).expect(200);
    });
  });
});

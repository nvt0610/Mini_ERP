import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

const PASSWORD = 'mat-khau-test-123';
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

type Body = Record<string, unknown>;
interface Row {
  id: string;
  [key: string]: unknown;
}
interface Page {
  data: Row[];
  total: number;
}

describe('Master data (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const token: Partial<Record<Role, string>> = {};
  let adminId: string;
  let groupId: string;
  let uomId: string;

  const http = () => request(app.getHttpServer());
  const as = (role: Role) => ({ Authorization: `Bearer ${token[role]}` });
  const post = (role: Role, path: string, body: Body) =>
    http().post(`/api${path}`).set(as(role)).send(body);
  const patch = (role: Role, path: string, body: Body) =>
    http().patch(`/api${path}`).set(as(role)).send(body);
  const del = (role: Role, path: string) =>
    http().delete(`/api${path}`).set(as(role));
  const get = (role: Role, path: string) =>
    http().get(`/api${path}`).set(as(role));

  const itemBody = (code: string): Body => ({
    item_code: code,
    item_name: `Hàng ${code}`,
    item_group_id: groupId,
    uom_id: uomId,
  });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
  });

  beforeEach(async () => {
    await truncateAll(prisma);
    for (const role of Object.values(Role)) {
      const email = `${role.toLowerCase()}@test.local`;
      const user = await createUser(prisma, email, PASSWORD, [role]);
      if (role === Role.ADMIN) adminId = user.id;
      const res = await http()
        .post('/api/auth/login')
        .send({ email, password: PASSWORD });
      token[role] = (res.body as { access_token: string }).access_token;
    }
    groupId = (await prisma.itemGroup.create({ data: { name: 'Mặc định' } }))
      .id;
    uomId = (await prisma.uom.create({ data: { name: 'Cái' } })).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('phân quyền ghi (docs/MiniERP_Roles.md)', () => {
    let n = 0;
    const cases: [string, () => Body, Role[]][] = [
      ['/item-groups', () => ({ name: `Nhóm ${++n}` }), [Role.STOCK]],
      ['/uoms', () => ({ name: `ĐVT ${++n}` }), [Role.STOCK]],
      ['/warehouses', () => ({ name: `Kho ${++n}` }), [Role.STOCK]],
      ['/items', () => itemBody(`SP-${++n}`), [Role.STOCK]],
      ['/customers', () => ({ customer_name: `KH ${++n}` }), [Role.SALES]],
      ['/suppliers', () => ({ supplier_name: `NCC ${++n}` }), [Role.PURCHASE]],
      ['/modes-of-payment', () => ({ name: `PTTT ${++n}` }), []],
    ];

    it.each(cases)('POST %s', async (path, body, writers) => {
      for (const role of Object.values(Role)) {
        const allowed = role === Role.ADMIN || writers.includes(role);
        const res = await post(role, path, body());
        expect({ role, status: res.status }).toEqual({
          role,
          status: allowed ? 201 : 403,
        });
      }
    });

    it.each(cases)('GET %s: mọi role đều đọc được', async (path) => {
      for (const role of Object.values(Role)) {
        await get(role, path).expect(200);
      }
    });

    it('không có token → 401', async () => {
      await http().get('/api/items').expect(401);
    });
  });

  describe('master chỉ có tên (Item Group, UOM, Warehouse, Mode of Payment)', () => {
    it('CRUD đầy đủ + audit created_by/updated_by', async () => {
      const created = await post(Role.ADMIN, '/warehouses', {
        name: '  Kho chính  ',
      }).expect(201);
      const wh = created.body as Row;
      expect(wh).toMatchObject({
        name: 'Kho chính',
        disabled: false,
        created_by: adminId,
      });

      const updated = await patch(Role.STOCK, `/warehouses/${wh.id}`, {
        disabled: true,
      }).expect(200);
      expect(updated.body).toMatchObject({ disabled: true, name: 'Kho chính' });
      const stockUser = await prisma.user.findUniqueOrThrow({
        where: { email: 'stock@test.local' },
      });
      expect((updated.body as Row).updated_by).toBe(stockUser.id);

      await get(Role.SALES, `/warehouses/${wh.id}`).expect(200);
      await del(Role.ADMIN, `/warehouses/${wh.id}`).expect(204);
      await get(Role.ADMIN, `/warehouses/${wh.id}`).expect(404);
    });

    it('trùng tên → 409; tên rỗng → 400', async () => {
      await post(Role.ADMIN, '/uoms', { name: 'Cái' }).expect(409);
      await post(Role.ADMIN, '/uoms', { name: '   ' }).expect(400);
    });

    it('UOM / Item Group không có disabled → 400', async () => {
      await patch(Role.ADMIN, `/uoms/${uomId}`, { disabled: true }).expect(400);
      await patch(Role.ADMIN, `/item-groups/${groupId}`, {
        disabled: true,
      }).expect(400);
    });

    it('xoá UOM / Item Group đang được Item dùng → 409', async () => {
      await post(Role.ADMIN, '/items', itemBody('SP-1')).expect(201);
      await del(Role.ADMIN, `/uoms/${uomId}`).expect(409);
      await del(Role.ADMIN, `/item-groups/${groupId}`).expect(409);
    });

    it('id không tồn tại → 404; id sai định dạng → 400', async () => {
      await get(Role.ADMIN, `/uoms/${MISSING_ID}`).expect(404);
      await patch(Role.ADMIN, `/uoms/${MISSING_ID}`, { name: 'x' }).expect(404);
      await del(Role.ADMIN, `/uoms/${MISSING_ID}`).expect(404);
      await get(Role.ADMIN, '/uoms/abc').expect(400);
    });
  });

  describe('danh sách: phân trang, tìm kiếm, lọc disabled', () => {
    beforeEach(async () => {
      await prisma.warehouse.createMany({
        data: [
          { name: 'Kho 1 Hà Nội' },
          { name: 'Kho 2 Đà Nẵng', disabled: true },
          { name: 'Kho 3 HCM' },
        ],
      });
    });

    it('page_size + total + sắp theo tên', async () => {
      const res = await get(Role.SALES, '/warehouses?page=1&page_size=2');
      const page = res.body as Page;
      expect(page.total).toBe(3);
      expect(page.data).toHaveLength(2);
      expect(page.data.map((w) => w.name)).toEqual([
        'Kho 1 Hà Nội',
        'Kho 2 Đà Nẵng',
      ]);
    });

    it('q không phân biệt hoa thường; disabled=false lọc kho đang dùng', async () => {
      const byQ = (await get(Role.SALES, '/warehouses?q=hà nội')).body as Page;
      expect(byQ.data.map((w) => w.name)).toEqual(['Kho 1 Hà Nội']);

      const active = (await get(Role.SALES, '/warehouses?disabled=false'))
        .body as Page;
      expect(active.total).toBe(2);
    });

    it('page_size > 100 → 400', async () => {
      await get(Role.SALES, '/warehouses?page_size=101').expect(400);
    });
  });

  describe('Customer / Supplier', () => {
    it('tạo, tìm theo tên/sđt/email, disable', async () => {
      const res = await post(Role.SALES, '/customers', {
        customer_name: 'Công ty ABC',
        phone: '0901 234 567',
        email: 'lienhe@abc.vn',
      }).expect(201);
      const id = (res.body as Row).id;

      for (const q of ['abc', '0901', 'lienhe']) {
        const page = (await get(Role.STOCK, `/customers?q=${q}`)).body as Page;
        expect(page.total).toBe(1);
      }

      await patch(Role.SALES, `/customers/${id}`, { disabled: true }).expect(
        200,
      );
      const active = (await get(Role.SALES, '/customers?disabled=false'))
        .body as Page;
      expect(active.total).toBe(0);
    });

    it('validate: thiếu tên, email sai, sđt sai, field lạ → 400', async () => {
      await post(Role.PURCHASE, '/suppliers', { phone: '0901234567' }).expect(
        400,
      );
      await post(Role.PURCHASE, '/suppliers', {
        supplier_name: 'X',
        email: 'khong-phai-email',
      }).expect(400);
      await post(Role.PURCHASE, '/suppliers', {
        supplier_name: 'X',
        phone: 'abc',
      }).expect(400);
      await post(Role.PURCHASE, '/suppliers', {
        supplier_name: 'X',
        customer_name: 'Y',
      }).expect(400);
    });
  });

  describe('Item', () => {
    it('tạo: số nhận number hoặc string, trả về string; kèm tên nhóm + ĐVT', async () => {
      const res = await post(Role.STOCK, '/items', {
        ...itemBody('SP-0001'),
        min_qty: 10,
        standard_buying_rate: '12000',
        standard_selling_rate: 15000.5,
      }).expect(201);
      expect(res.body).toMatchObject({
        item_code: 'SP-0001',
        is_stock_item: true,
        min_qty: '10',
        standard_buying_rate: '12000',
        standard_selling_rate: '15000.5',
        item_group: { name: 'Mặc định' },
        uom: { name: 'Cái' },
      });
    });

    it('validate số: âm, quá số lẻ → 400', async () => {
      const base = itemBody('SP-X');
      await post(Role.STOCK, '/items', {
        ...base,
        standard_buying_rate: '-1',
      }).expect(400);
      await post(Role.STOCK, '/items', {
        ...base,
        standard_buying_rate: '1.234',
      }).expect(400);
      await post(Role.STOCK, '/items', { ...base, min_qty: '1.2345' }).expect(
        400,
      );
    });

    it('item_code trùng → 409; ký tự lạ → 400; nhóm không tồn tại → 400', async () => {
      await post(Role.STOCK, '/items', itemBody('SP-1')).expect(201);
      await post(Role.STOCK, '/items', itemBody('SP-1')).expect(409);
      await post(Role.STOCK, '/items', itemBody('SP 1')).expect(400);
      await post(Role.STOCK, '/items', {
        ...itemBody('SP-2'),
        item_group_id: MISSING_ID,
      }).expect(400);
    });

    it('không sửa được item_code', async () => {
      const id = (
        (await post(Role.STOCK, '/items', itemBody('SP-1'))).body as Row
      ).id;
      await patch(Role.STOCK, `/items/${id}`, { item_code: 'SP-2' }).expect(
        400,
      );
    });

    it('đã có sổ kho: không đổi uom_id / is_stock_item, vẫn đổi tên/giá được, không xoá được', async () => {
      const id = (
        (await post(Role.STOCK, '/items', itemBody('SP-1'))).body as Row
      ).id;
      const wh = await prisma.warehouse.create({ data: { name: 'Kho' } });
      const otherUom = await prisma.uom.create({ data: { name: 'Hộp' } });
      await prisma.stockLedgerEntry.create({
        data: {
          item_id: id,
          warehouse_id: wh.id,
          posting_datetime: new Date(),
          actual_qty: 5,
          qty_after_transaction: 5,
          incoming_rate: 100,
          valuation_rate: 100,
          stock_value_difference: 500,
          voucher_type: 'STOCK_ENTRY',
          voucher_id: MISSING_ID,
          voucher_detail_id: MISSING_ID,
        },
      });

      await patch(Role.STOCK, `/items/${id}`, { uom_id: otherUom.id }).expect(
        409,
      );
      await patch(Role.STOCK, `/items/${id}`, {
        is_stock_item: false,
      }).expect(409);
      await patch(Role.STOCK, `/items/${id}`, {
        item_name: 'Tên mới',
        standard_selling_rate: '20000',
      }).expect(200);
      await del(Role.STOCK, `/items/${id}`).expect(409);
      await patch(Role.STOCK, `/items/${id}`, { disabled: true }).expect(200);
    });

    it('chưa có sổ kho: đổi uom_id được, xoá được', async () => {
      const id = (
        (await post(Role.STOCK, '/items', itemBody('SP-1'))).body as Row
      ).id;
      const otherUom = await prisma.uom.create({ data: { name: 'Hộp' } });
      await patch(Role.STOCK, `/items/${id}`, { uom_id: otherUom.id }).expect(
        200,
      );
      await del(Role.STOCK, `/items/${id}`).expect(204);
    });

    it('lọc theo item_group_id và tìm theo mã/tên', async () => {
      const g2 = await prisma.itemGroup.create({ data: { name: 'Nhóm 2' } });
      await post(Role.STOCK, '/items', itemBody('BUT-1')).expect(201);
      await post(Role.STOCK, '/items', {
        ...itemBody('GIAY-1'),
        item_name: 'Giấy A4',
        item_group_id: g2.id,
      }).expect(201);

      const byGroup = (await get(Role.SALES, `/items?item_group_id=${g2.id}`))
        .body as Page;
      expect(byGroup.data.map((i) => i.item_code)).toEqual(['GIAY-1']);
      const byName = (await get(Role.SALES, '/items?q=giấy')).body as Page;
      expect(byName.total).toBe(1);
    });
  });
});

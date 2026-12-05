import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { businessDateString } from '../src/common/time';
import { createTestApp, createUser, truncateAll } from './utils/test-app';

/**
 * API phục vụ frontend (skill erp-api-for-frontend):
 * filter danh sách (ngày, nhiều status, chứng từ nguồn, còn nợ), connections,
 * tên chứng từ nguồn trên dòng, tồn thấp trên stock/balance.
 *
 * Kịch bản dựng một lần (beforeAll), các test chủ yếu chỉ đọc; test làm đổi dữ liệu để cuối.
 */
const PASSWORD = 'mat-khau-test-123';

type Body = Record<string, unknown>;
interface Ref {
  parent: { id: string; name: string };
}
interface Line {
  id: string;
  purchase_order_item: Ref | null;
  purchase_receipt_item: Ref | null;
  sales_order_item: Ref | null;
  delivery_note_item: Ref | null;
}
interface Doc {
  id: string;
  name: string;
  status: string;
  items: Line[];
}
interface Link {
  doctype: string;
  id: string;
  name: string;
  docstatus: number;
  status: string | null;
  is_return?: boolean;
  payment_type?: string;
}
interface Connections {
  sources: Link[];
  targets: Link[];
  returns: Link[];
  payments: Link[];
}
interface Page<T> {
  data: T[];
  total: number;
}
interface BinRow {
  id: string;
  item_id: string;
  min_qty: string;
  below_min_qty: boolean;
}

describe('API cho frontend (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const token: Partial<Record<Role, string>> = {};
  const today = businessDateString();
  const tomorrow = businessDateString(new Date(Date.now() + 86_400_000));

  // dữ liệu kịch bản
  let pen: string; // item có min_qty = 20
  let ink: string; // item không theo dõi tồn tối thiểu
  let A: string;
  let cash: string;
  let po: Doc;
  let pr: Doc;
  let prReturn: Doc;
  let pinv: Doc;
  let payPe: Doc;
  let so: Doc;
  let dn: Doc;
  let sinv: Doc;

  const http = () => request(app.getHttpServer());
  const call = (
    method: 'get' | 'post' | 'put',
    path: string,
    role: Role,
    body?: Body,
  ) => {
    const req = http()
      [method](`/api${path}`)
      .set({ Authorization: `Bearer ${token[role]}` });
    return body ? req.send(body) : req;
  };
  const ok = async <T>(
    method: 'get' | 'post' | 'put',
    path: string,
    role: Role,
    body?: Body,
  ): Promise<T> => {
    const res = await call(method, path, role, body);
    if (res.status >= 300)
      throw new Error(
        `${method} ${path} → ${res.status} ${JSON.stringify(res.body)}`,
      );
    return res.body as T;
  };
  const submit = (resource: string, id: string, role: Role) =>
    ok<Doc>('post', `/${resource}/${id}/submit`, role);
  const links = (resource: string, id: string, role: Role) =>
    ok<Connections>('get', `/${resource}/${id}/connections`, role);
  const names = (l: Link[]) => l.map((x) => x.name);
  const list = (path: string, role: Role) => ok<Page<Doc>>('get', path, role);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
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
    const mk = (code: string, min: number) =>
      prisma.item.create({
        data: {
          item_code: code,
          item_name: code,
          item_group_id: g.id,
          uom_id: u.id,
          min_qty: min,
          standard_buying_rate: 100,
          standard_selling_rate: 150,
        },
      });
    pen = (await mk('SP-1', 20)).id;
    ink = (await mk('SP-2', 0)).id;
    A = (await prisma.warehouse.create({ data: { name: 'Kho A' } })).id;
    const s1 = (
      await prisma.supplier.create({ data: { supplier_name: 'NCC 1' } })
    ).id;
    const c1 = (
      await prisma.customer.create({ data: { customer_name: 'Khách 1' } })
    ).id;
    cash = (await prisma.modeOfPayment.create({ data: { name: 'Tiền mặt' } }))
      .id;

    // Mua: PO(pen 10, ink 5) → PR → trả 2 pen → PINV từ PR → trả 300
    const poDraft = await ok<Doc>('post', '/purchase-orders', Role.PURCHASE, {
      supplier_id: s1,
      items: [
        { item_id: pen, warehouse_id: A, qty: 10 },
        { item_id: ink, warehouse_id: A, qty: 5 },
      ],
    });
    po = await submit('purchase-orders', poDraft.id, Role.PURCHASE);
    const prDraft = await ok<Doc>(
      'post',
      `/purchase-receipts/from-purchase-order/${po.id}`,
      Role.PURCHASE,
    );
    pr = await submit('purchase-receipts', prDraft.id, Role.PURCHASE);
    const penLine = pr.items[0].id;
    const retDraft = await ok<Doc>(
      'post',
      `/purchase-receipts/${pr.id}/make-return`,
      Role.PURCHASE,
      { items: [{ return_against_item_id: penLine, qty: 2 }] },
    );
    prReturn = await submit('purchase-receipts', retDraft.id, Role.PURCHASE);
    const pinvDraft = await ok<Doc>(
      'post',
      `/purchase-invoices/from-purchase-receipt/${pr.id}`,
      Role.PURCHASE,
    );
    pinv = await submit('purchase-invoices', pinvDraft.id, Role.PURCHASE);
    const peDraft = await ok<Doc>('post', '/payment-entries', Role.PURCHASE, {
      reference_doctype: 'Purchase Invoice',
      reference_id: pinv.id,
      mode_of_payment_id: cash,
      paid_amount: 300,
    });
    payPe = await submit('payment-entries', peDraft.id, Role.PURCHASE);

    // Bán: SO(ink 3) → DN → SINV (chưa thu)
    const soDraft = await ok<Doc>('post', '/sales-orders', Role.SALES, {
      customer_id: c1,
      items: [{ item_id: ink, warehouse_id: A, qty: 3 }],
    });
    so = await submit('sales-orders', soDraft.id, Role.SALES);
    const dnDraft = await ok<Doc>(
      'post',
      `/delivery-notes/from-sales-order/${so.id}`,
      Role.SALES,
    );
    dn = await submit('delivery-notes', dnDraft.id, Role.SALES);
    const sinvDraft = await ok<Doc>(
      'post',
      `/sales-invoices/from-delivery-note/${dn.id}`,
      Role.SALES,
    );
    sinv = await submit('sales-invoices', sinvDraft.id, Role.SALES);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('connections', () => {
    it('PO: phiếu nhập + hoá đơn là chứng từ sau, phiếu trả nằm ở returns', async () => {
      const c = await links('purchase-orders', po.id, Role.PURCHASE);
      expect(c.sources).toEqual([]);
      expect(names(c.targets)).toEqual([pr.name, pinv.name]);
      expect(c.targets[0]).toMatchObject({
        doctype: 'Purchase Receipt',
        docstatus: 1,
        is_return: false,
      });
      expect(names(c.returns)).toEqual([prReturn.name]);
    });

    it('STOCK xem PO nhưng không thấy hoá đơn mua', async () => {
      const c = await links('purchase-orders', po.id, Role.STOCK);
      expect(names(c.targets)).toEqual([pr.name]);
      expect(names(c.returns)).toEqual([prReturn.name]);
    });

    it('PR: nguồn là PO, sau là PINV, có phiếu trả', async () => {
      const c = await links('purchase-receipts', pr.id, Role.PURCHASE);
      expect(names(c.sources)).toEqual([po.name]);
      expect(names(c.targets)).toEqual([pinv.name]);
      expect(names(c.returns)).toEqual([prReturn.name]);
    });

    it('phiếu trả: nguồn gồm phiếu nhập gốc', async () => {
      const c = await links('purchase-receipts', prReturn.id, Role.PURCHASE);
      expect(names(c.sources)).toContain(pr.name);
      expect(c.targets).toEqual([]);
    });

    it('PINV: nguồn PO + PR, có phiếu chi', async () => {
      const c = await links('purchase-invoices', pinv.id, Role.PURCHASE);
      expect(names(c.sources)).toEqual([po.name, pr.name]);
      expect(c.payments).toEqual([
        expect.objectContaining({
          doctype: 'Payment Entry',
          name: payPe.name,
          payment_type: 'Pay',
          status: null,
        }),
      ]);
    });

    it('Payment Entry: nguồn là hoá đơn; SALES không xem được phiếu chi', async () => {
      const c = await links('payment-entries', payPe.id, Role.PURCHASE);
      expect(names(c.sources)).toEqual([pinv.name]);
      await call(
        'get',
        `/payment-entries/${payPe.id}/connections`,
        Role.SALES,
      ).expect(403);
    });

    it('SO / DN / SINV liên kết đủ chiều; STOCK không thấy hoá đơn bán', async () => {
      const cso = await links('sales-orders', so.id, Role.SALES);
      expect(names(cso.targets)).toEqual([dn.name, sinv.name]);
      const cstock = await links('sales-orders', so.id, Role.STOCK);
      expect(names(cstock.targets)).toEqual([dn.name]);
      const cdn = await links('delivery-notes', dn.id, Role.SALES);
      expect(names(cdn.sources)).toEqual([so.name]);
      expect(names(cdn.targets)).toEqual([sinv.name]);
      const csinv = await links('sales-invoices', sinv.id, Role.SALES);
      expect(names(csinv.sources)).toEqual([so.name, dn.name]);
      expect(csinv.payments).toEqual([]);
    });

    it('phân quyền và 404', async () => {
      await call(
        'get',
        `/purchase-orders/${po.id}/connections`,
        Role.SALES,
      ).expect(403);
      await call(
        'get',
        `/purchase-invoices/${pinv.id}/connections`,
        Role.STOCK,
      ).expect(403);
      await call(
        'get',
        '/purchase-orders/00000000-0000-4000-8000-000000000000/connections',
        Role.PURCHASE,
      ).expect(404);
    });
  });

  describe('tên chứng từ nguồn trên dòng', () => {
    it('PR, PINV, DN, SINV trả parent { id, name } của dòng nguồn', async () => {
      const prDoc = await ok<Doc>(
        'get',
        `/purchase-receipts/${pr.id}`,
        Role.PURCHASE,
      );
      expect(prDoc.items[0].purchase_order_item?.parent).toEqual({
        id: po.id,
        name: po.name,
      });
      const inv = await ok<Doc>(
        'get',
        `/purchase-invoices/${pinv.id}`,
        Role.PURCHASE,
      );
      expect(inv.items[0].purchase_receipt_item?.parent.name).toBe(pr.name);
      expect(inv.items[0].purchase_order_item?.parent.name).toBe(po.name);
      const dnDoc = await ok<Doc>(
        'get',
        `/delivery-notes/${dn.id}`,
        Role.SALES,
      );
      expect(dnDoc.items[0].sales_order_item?.parent.name).toBe(so.name);
      const sDoc = await ok<Doc>(
        'get',
        `/sales-invoices/${sinv.id}`,
        Role.SALES,
      );
      expect(sDoc.items[0].delivery_note_item?.parent.name).toBe(dn.name);
      expect(sDoc.items[0].sales_order_item?.parent.name).toBe(so.name);
    });
  });

  describe('filter danh sách', () => {
    it('status nhận nhiều giá trị (lặp tham số hoặc dấu phẩy)', async () => {
      // pinv đã trả 300 → Partly Paid
      const a = await list(
        '/purchase-invoices?status=Unpaid&status=Partly%20Paid',
        Role.PURCHASE,
      );
      expect(names(a.data as unknown as Link[])).toEqual([pinv.name]);
      const b = await list(
        '/purchase-invoices?status=Unpaid,Partly%20Paid',
        Role.PURCHASE,
      );
      expect(b.total).toBe(1);
      const c = await list('/purchase-invoices?status=Paid', Role.PURCHASE);
      expect(c.total).toBe(0);
    });

    it('status sai tập giá trị của loại chứng từ → 400', async () => {
      await call('get', '/purchase-orders?status=Unpaid', Role.PURCHASE).expect(
        400,
      );
      await call('get', '/sales-invoices?status=Unknown', Role.SALES).expect(
        400,
      );
    });

    it('from_date / to_date theo ngày chứng từ', async () => {
      const t = await list(
        `/purchase-orders?from_date=${today}&to_date=${today}`,
        Role.PURCHASE,
      );
      expect(t.total).toBe(1);
      const later = await list(
        `/purchase-orders?from_date=${tomorrow}`,
        Role.PURCHASE,
      );
      expect(later.total).toBe(0);
      const pe = await list(`/payment-entries?to_date=${today}`, Role.PURCHASE);
      expect(pe.total).toBe(1);
      const ste = await list(
        `/stock-entries?from_date=${tomorrow}`,
        Role.STOCK,
      );
      expect(ste.total).toBe(0);
      await call(
        'get',
        '/purchase-orders?from_date=05-12-2026',
        Role.PURCHASE,
      ).expect(400);
    });

    it('lọc theo chứng từ nguồn', async () => {
      const prs = await list(
        `/purchase-receipts?purchase_order_id=${po.id}&is_return=false`,
        Role.PURCHASE,
      );
      expect(names(prs.data as unknown as Link[])).toEqual([pr.name]);
      const rets = await list(
        `/purchase-receipts?purchase_order_id=${po.id}&is_return=true`,
        Role.PURCHASE,
      );
      expect(names(rets.data as unknown as Link[])).toEqual([prReturn.name]);
      const byPr = await list(
        `/purchase-invoices?purchase_receipt_id=${pr.id}&purchase_order_id=${po.id}`,
        Role.PURCHASE,
      );
      expect(byPr.total).toBe(1);
      const other = await list(
        `/purchase-invoices?purchase_receipt_id=${prReturn.id}`,
        Role.PURCHASE,
      );
      expect(other.total).toBe(0);
      const dns = await list(
        `/delivery-notes?sales_order_id=${so.id}`,
        Role.SALES,
      );
      expect(dns.total).toBe(1);
      const sinvs = await list(
        `/sales-invoices?delivery_note_id=${dn.id}&sales_order_id=${so.id}`,
        Role.SALES,
      );
      expect(sinvs.total).toBe(1);
    });
  });

  describe('tồn thấp trên stock/balance', () => {
    it('trả min_qty, below_min_qty và lọc below_min / bin_id', async () => {
      // pen: nhập 10, trả 2 → tồn 8 < min 20. ink: nhập 5, xuất 3 → tồn 2, min 0 → không tính.
      const all = await ok<Page<BinRow>>('get', '/stock/balance', Role.SALES);
      expect(all.total).toBe(2);
      const penBin = all.data.find((b) => b.item_id === pen)!;
      const inkBin = all.data.find((b) => b.item_id === ink)!;
      expect(penBin).toMatchObject({ min_qty: '20', below_min_qty: true });
      expect(inkBin).toMatchObject({ min_qty: '0', below_min_qty: false });

      const low = await ok<Page<BinRow>>(
        'get',
        '/stock/balance?below_min=true',
        Role.SALES,
      );
      expect(low.data.map((b) => b.item_id)).toEqual([pen]);

      const one = await ok<Page<BinRow>>(
        'get',
        `/stock/balance?bin_id=${inkBin.id}`,
        Role.STOCK,
      );
      expect(one.data.map((b) => b.id)).toEqual([inkBin.id]);
    });
  });

  // Đổi dữ liệu → để cuối.
  describe('outstanding=true', () => {
    it('chỉ hoá đơn đã submit còn nợ; trả hết thì biến mất', async () => {
      const before = await list(
        '/purchase-invoices?outstanding=true',
        Role.PURCHASE,
      );
      expect(before.total).toBe(1);
      const unpaidSales = await list(
        '/sales-invoices?outstanding=true',
        Role.SALES,
      );
      expect(unpaidSales.total).toBe(1);

      const pe = await ok<Doc>('post', '/payment-entries', Role.PURCHASE, {
        reference_doctype: 'Purchase Invoice',
        reference_id: pinv.id,
        mode_of_payment_id: cash,
      });
      await submit('payment-entries', pe.id, Role.PURCHASE);

      const after = await list(
        '/purchase-invoices?outstanding=true',
        Role.PURCHASE,
      );
      expect(after.total).toBe(0);
      const c = await links('purchase-invoices', pinv.id, Role.PURCHASE);
      expect(c.payments).toHaveLength(2); // 300 + phần còn lại
    });
  });
});

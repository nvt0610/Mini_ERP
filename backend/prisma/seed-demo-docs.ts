/**
 * Chứng từ demo: tồn đầu kỳ, mua hàng, bán hàng, thanh toán — tạo QUA SERVICE THẬT
 * (không insert thẳng DB) nên sổ kho, giá vốn, công nợ, status đều đúng như dùng API.
 *
 * Chạy sau `npm run seed:demo` (cần master data demo + ADMIN):
 *   npm run seed:demo-docs        (container: npm run seed:demo-docs:prod)
 * Đã có Purchase Order nào thì bỏ qua (không tạo trùng).
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { RequestContext } from '../src/common/context/request-context';
import { PurchaseInvoiceService } from '../src/modules/buying/purchase-invoice/purchase-invoice.service';
import { PurchaseOrderService } from '../src/modules/buying/purchase-order/purchase-order.service';
import { PurchaseReceiptService } from '../src/modules/buying/purchase-receipt/purchase-receipt.service';
import { PaymentEntryService } from '../src/modules/payment/payment-entry.service';
import { DeliveryNoteService } from '../src/modules/selling/delivery-note/delivery-note.service';
import { SalesInvoiceService } from '../src/modules/selling/sales-invoice/sales-invoice.service';
import { SalesOrderService } from '../src/modules/selling/sales-order/sales-order.service';
import { StockEntryService } from '../src/modules/stock/stock-entry/stock-entry.service';
import { PrismaService } from '../src/prisma/prisma.service';

async function main(): Promise<void> {
  process.env.LOG_LEVEL ??= 'warn';
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const prisma = app.get(PrismaService);
    if ((await prisma.purchaseOrder.count()) > 0) {
      console.log('Đã có chứng từ — bỏ qua seed chứng từ demo.');
      return;
    }
    const admin = await prisma.user.findFirst({
      where: { enabled: true, roles: { some: { role: Role.ADMIN } } },
    });
    if (!admin)
      throw new Error('Chưa có ADMIN — chạy npm run prisma:seed trước');

    const item = async (code: string) =>
      (await prisma.item.findUniqueOrThrow({ where: { item_code: code } })).id;
    const wh = (
      await prisma.warehouse.findUniqueOrThrow({ where: { name: 'Kho chính' } })
    ).id;
    const customer = async (name: string) =>
      (
        await prisma.customer.findFirstOrThrow({
          where: { customer_name: name },
        })
      ).id;
    const supplier = async (name: string) =>
      (
        await prisma.supplier.findFirstOrThrow({
          where: { supplier_name: name },
        })
      ).id;
    const bank = (
      await prisma.modeOfPayment.findUniqueOrThrow({
        where: { name: 'Bank Transfer' },
      })
    ).id;
    const cash = (
      await prisma.modeOfPayment.findUniqueOrThrow({ where: { name: 'Cash' } })
    ).id;

    const ste = app.get(StockEntryService);
    const po = app.get(PurchaseOrderService);
    const pr = app.get(PurchaseReceiptService);
    const pinv = app.get(PurchaseInvoiceService);
    const so = app.get(SalesOrderService);
    const dn = app.get(DeliveryNoteService);
    const sinv = app.get(SalesInvoiceService);
    const pe = app.get(PaymentEntryService);

    // Chạy với danh nghĩa ADMIN (created_by, quyền phiếu thu/chi).
    await RequestContext.run(async () => {
      RequestContext.setUser({ id: admin.id, roles: [Role.ADMIN] });

      // 1. Tồn đầu kỳ
      const opening = await ste.create({
        stock_entry_type: 'Material Receipt',
        items: [
          {
            item_id: await item('BUT-XANH'),
            t_warehouse_id: wh,
            qty: '30',
            basic_rate: '45000',
          },
          {
            item_id: await item('GIAY-A4'),
            t_warehouse_id: wh,
            qty: '80',
            basic_rate: '62000',
          },
          {
            item_id: await item('CHUOT-KD'),
            t_warehouse_id: wh,
            qty: '8',
            basic_rate: '150000',
          },
        ],
      });
      await ste.submit(opening.id);

      // 2. Mua: PO → nhận đủ → hoá đơn → trả một nửa
      const po1 = await po.create({
        supplier_id: await supplier('Văn phòng phẩm Hồng Hà'),
        items: [
          { item_id: await item('BUT-XANH'), warehouse_id: wh, qty: '20' },
          { item_id: await item('SO-TAY'), warehouse_id: wh, qty: '15' },
        ],
      });
      await po.submit(po1.id);
      const pr1 = await pr.createFromPurchaseOrder(po1.id);
      await pr.submit(pr1.id);
      const pinv1 = await pinv.createFromPurchaseReceipt(pr1.id);
      const pinv1s = await pinv.submit(pinv1.id);
      const pay1 = await pe.create({
        reference_doctype: 'Purchase Invoice',
        reference_id: pinv1.id,
        mode_of_payment_id: bank,
        paid_amount: pinv1s.grand_total.div(2).toFixed(2),
        reference_no: 'UNC-0001',
      });
      await pe.submit(pay1.id);

      // PO chưa nhận hàng (để thấy status To Receive and Bill)
      const po2 = await po.create({
        supplier_id: await supplier('Phân phối điện tử Sao Việt'),
        items: [
          { item_id: await item('BAN-PHIM'), warehouse_id: wh, qty: '5' },
        ],
      });
      await po.submit(po2.id);

      // 3. Bán: SO → giao đủ → hoá đơn → thu một phần
      const so1 = await so.create({
        customer_id: await customer('Công ty TNHH An Phát'),
        items: [
          { item_id: await item('GIAY-A4'), warehouse_id: wh, qty: '30' },
          { item_id: await item('BUT-XANH'), warehouse_id: wh, qty: '10' },
          { item_id: await item('DV-LAPDAT'), warehouse_id: wh, qty: '2' },
        ],
      });
      await so.submit(so1.id);
      const dn1 = await dn.createFromSalesOrder(so1.id);
      await dn.submit(dn1.id);
      const sinv1 = await sinv.createFromDeliveryNote(dn1.id);
      await sinv.submit(sinv1.id);
      const rec1 = await pe.create({
        reference_doctype: 'Sales Invoice',
        reference_id: sinv1.id,
        mode_of_payment_id: cash,
        paid_amount: '1000000',
      });
      await pe.submit(rec1.id);

      // SO giao một phần (để thấy status To Deliver and Bill)
      const so2 = await so.create({
        customer_id: await customer('Cửa hàng Minh Tâm'),
        items: [
          { item_id: await item('CHUOT-KD'), warehouse_id: wh, qty: '6' },
        ],
      });
      await so.submit(so2.id);
      const dn2 = await dn.createFromSalesOrder(so2.id);
      const partial = await dn.update(dn2.id, {
        customer_id: dn2.customer_id,
        items: dn2.items.map((l) => ({
          item_id: l.item_id,
          warehouse_id: l.warehouse_id,
          qty: '4',
          sales_order_item_id: l.sales_order_item_id ?? undefined,
        })),
      });
      await dn.submit(partial.id); // còn 4 chuột < min 5 → thông báo tồn thấp
    });
    console.log(
      'Chứng từ demo: tồn đầu kỳ, 2 PO (1 đã nhận + hoá đơn + trả 1 nửa), 2 SO (1 giao đủ + hoá đơn + thu 1 phần, 1 giao một phần).',
    );
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});

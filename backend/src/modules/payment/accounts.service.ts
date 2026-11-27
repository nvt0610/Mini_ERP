import { Injectable, OnModuleInit } from '@nestjs/common';
import { NotificationKind, Prisma, Role } from '@prisma/client';
import { InvoiceDoctype, InvoiceStatus } from '../../common/erp-enums';
import { JobsService } from '../../common/jobs/jobs.service';
import { NotificationService } from '../notification/notification.service';
import { businessToday } from '../../common/time';
import { PrismaService } from '../../prisma/prisma.service';
import { AgingRow, agingByParty } from './aging';

export const INVOICE_REFRESH_OVERDUE = 'invoice.refresh-overdue';

export interface AgingReport {
  as_of: Date;
  rows: (AgingRow & { party_name: string })[];
  total: Omit<AgingRow, 'party_id' | 'oldest_age_days'>;
}

/** Công nợ phải thu / phải trả + đánh dấu Overdue (Overview 5.8, 5.9). */
@Injectable()
export class AccountsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly notifications: NotificationService,
  ) {}

  onModuleInit(): void {
    this.jobs.register(INVOICE_REFRESH_OVERDUE, async () => {
      await this.refreshOverdue();
    });
    // 00:05 mỗi ngày theo giờ doanh nghiệp (chỉ chạy khi có Redis/BullMQ).
    this.jobs.schedule(INVOICE_REFRESH_OVERDUE, '5 0 * * *');
  }

  /**
   * Đánh dấu Overdue cho hoá đơn quá hạn còn nợ + thông báo INVOICE_OVERDUE
   * (hoá đơn bán → SALES, mua → PURCHASE, kèm ADMIN). Status chỉ tự tính lại khi có
   * thay đổi (submit / thanh toán) nên cần job hằng ngày. Idempotent: chạy lại không đổi gì.
   */
  async refreshOverdue(): Promise<{
    sales_invoices: number;
    purchase_invoices: number;
  }> {
    const where = {
      docstatus: 1,
      outstanding_amount: { gt: 0 },
      due_date: { lt: businessToday() },
      status: {
        in: [InvoiceStatus.UNPAID, InvoiceStatus.PARTLY_PAID] as string[],
      },
    };
    const [sales, purchases] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where,
        select: {
          id: true,
          name: true,
          outstanding_amount: true,
          customer: { select: { customer_name: true } },
        },
      }),
      this.prisma.purchaseInvoice.findMany({
        where,
        select: {
          id: true,
          name: true,
          outstanding_amount: true,
          supplier: { select: { supplier_name: true } },
        },
      }),
    ]);
    const data = { status: InvoiceStatus.OVERDUE };
    await this.prisma.$transaction([
      this.prisma.salesInvoice.updateMany({
        where: { ...where, id: { in: sales.map((i) => i.id) } },
        data,
      }),
      this.prisma.purchaseInvoice.updateMany({
        where: { ...where, id: { in: purchases.map((i) => i.id) } },
        data,
      }),
    ]);
    for (const i of sales) {
      await this.notifications.notifyRoles([Role.SALES], {
        kind: NotificationKind.INVOICE_OVERDUE,
        title: `Hoá đơn quá hạn: ${i.name} (${i.customer.customer_name}) còn phải thu ${i.outstanding_amount.toString()}`,
        ref_doctype: InvoiceDoctype.SALES_INVOICE,
        ref_id: i.id,
      });
    }
    for (const i of purchases) {
      await this.notifications.notifyRoles([Role.PURCHASE], {
        kind: NotificationKind.INVOICE_OVERDUE,
        title: `Hoá đơn quá hạn: ${i.name} (${i.supplier.supplier_name}) còn phải trả ${i.outstanding_amount.toString()}`,
        ref_doctype: InvoiceDoctype.PURCHASE_INVOICE,
        ref_id: i.id,
      });
    }
    return {
      sales_invoices: sales.length,
      purchase_invoices: purchases.length,
    };
  }

  async receivable(partyId?: string): Promise<AgingReport> {
    const invoices = await this.prisma.salesInvoice.findMany({
      where: {
        docstatus: 1,
        outstanding_amount: { gt: 0 },
        ...(partyId ? { customer_id: partyId } : {}),
      },
      select: {
        customer_id: true,
        outstanding_amount: true,
        posting_date: true,
        due_date: true,
      },
    });
    const names = await this.prisma.customer.findMany({
      where: { id: { in: [...new Set(invoices.map((i) => i.customer_id))] } },
      select: { id: true, customer_name: true },
    });
    return this.report(
      invoices.map((i) => ({ ...i, party_id: i.customer_id })),
      new Map(names.map((n) => [n.id, n.customer_name])),
    );
  }

  async payable(partyId?: string): Promise<AgingReport> {
    const invoices = await this.prisma.purchaseInvoice.findMany({
      where: {
        docstatus: 1,
        outstanding_amount: { gt: 0 },
        ...(partyId ? { supplier_id: partyId } : {}),
      },
      select: {
        supplier_id: true,
        outstanding_amount: true,
        posting_date: true,
        due_date: true,
      },
    });
    const names = await this.prisma.supplier.findMany({
      where: { id: { in: [...new Set(invoices.map((i) => i.supplier_id))] } },
      select: { id: true, supplier_name: true },
    });
    return this.report(
      invoices.map((i) => ({ ...i, party_id: i.supplier_id })),
      new Map(names.map((n) => [n.id, n.supplier_name])),
    );
  }

  private report(
    invoices: Parameters<typeof agingByParty>[0],
    names: Map<string, string>,
  ): AgingReport {
    const as_of = businessToday();
    const rows = agingByParty(invoices, as_of).map((r) => ({
      ...r,
      party_name: names.get(r.party_id) ?? r.party_id,
    }));
    type Amount =
      'outstanding' | 'range_0_30' | 'range_31_60' | 'range_61_plus';
    const sum = (k: Amount) =>
      rows.reduce((s, r) => s.plus(r[k]), new Prisma.Decimal(0));
    return {
      as_of,
      rows,
      total: {
        invoice_count: rows.reduce((n, r) => n + r.invoice_count, 0),
        outstanding: sum('outstanding'),
        range_0_30: sum('range_0_30'),
        range_31_60: sum('range_31_60'),
        range_61_plus: sum('range_61_plus'),
      },
    };
  }
}

import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InvoiceStatus } from '../../common/erp-enums';
import { businessToday } from '../../common/time';
import { PrismaService } from '../../prisma/prisma.service';
import { AgingRow, agingByParty } from './aging';

export interface AgingReport {
  as_of: Date;
  rows: (AgingRow & { party_name: string })[];
  total: Omit<AgingRow, 'party_id' | 'oldest_age_days'>;
}

/** Công nợ phải thu / phải trả + đánh dấu Overdue (Overview 5.8, 5.9). */
@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Đánh dấu Overdue cho hoá đơn quá hạn còn nợ. Status chỉ được tính lại khi có thay đổi
   * (submit / thanh toán), nên cần chạy hằng ngày — tạm gọi qua API, sau gắn BullMQ cron.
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
    const data = { status: InvoiceStatus.OVERDUE };
    const [s, p] = await this.prisma.$transaction([
      this.prisma.salesInvoice.updateMany({ where, data }),
      this.prisma.purchaseInvoice.updateMany({ where, data }),
    ]);
    return { sales_invoices: s.count, purchase_invoices: p.count };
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

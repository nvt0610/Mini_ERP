import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Paginated } from '../../common/dto/pagination-query.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { RegisterQueryDto } from './report.dto';

type Decimal = Prisma.Decimal;

export interface RegisterRow {
  id: string;
  name: string;
  posting_date: Date;
  due_date: Date | null;
  party_id: string;
  party_name: string;
  grand_total: Decimal;
  outstanding_amount: Decimal;
  paid_amount: Decimal;
  status: string;
  item_count: number;
}

export interface RegisterTotals {
  invoice_count: number;
  grand_total: Decimal;
  paid_amount: Decimal;
  outstanding_amount: Decimal;
}

export type RegisterPage = Paginated<RegisterRow> & { totals: RegisterTotals };

/** Cấu hình từng bảng kê: view + tên cột đối tác (whitelist, không lấy từ input). */
const SOURCES = {
  sales: {
    view: 'v_sales_register',
    partyId: 'customer_id',
    partyName: 'customer_name',
  },
  purchase: {
    view: 'v_purchase_register',
    partyId: 'supplier_id',
    partyName: 'supplier_name',
  },
} as const;

/**
 * Sales / Purchase Register (bảng kê hoá đơn) đọc từ PostgreSQL View — cùng nguồn
 * với công cụ BI. Tổng tiền tính trên toàn bộ kết quả lọc, không chỉ trang hiện tại.
 */
@Injectable()
export class RegisterService {
  constructor(private readonly prisma: PrismaService) {}

  async register(
    kind: keyof typeof SOURCES,
    q: RegisterQueryDto,
  ): Promise<RegisterPage> {
    const src = SOURCES[kind];
    const view = Prisma.raw(`"${src.view}"`);
    const partyId = Prisma.raw(`"${src.partyId}"`);
    const partyName = Prisma.raw(`"${src.partyName}"`);

    const conds: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (q.from_date)
      conds.push(Prisma.sql`posting_date >= ${q.from_date}::date`);
    if (q.to_date) conds.push(Prisma.sql`posting_date <= ${q.to_date}::date`);
    if (q.party_id) conds.push(Prisma.sql`${partyId} = ${q.party_id}::uuid`);
    if (q.status) conds.push(Prisma.sql`status = ${q.status}`);
    if (q.q) {
      const like = `%${q.q.trim()}%`;
      conds.push(
        Prisma.sql`(name ILIKE ${like} OR ${partyName} ILIKE ${like})`,
      );
    }
    const where = Prisma.join(conds, ' AND ');

    const [rows, totals] = await Promise.all([
      this.prisma.$queryRaw<RegisterRow[]>`
        SELECT id, name, posting_date, due_date,
               ${partyId} AS party_id, ${partyName} AS party_name,
               grand_total, outstanding_amount, paid_amount, status,
               item_count::int AS item_count
        FROM ${view} WHERE ${where}
        ORDER BY posting_date DESC, name DESC
        LIMIT ${q.page_size} OFFSET ${(q.page - 1) * q.page_size}`,
      this.prisma.$queryRaw<RegisterTotals[]>`
        SELECT count(*)::int AS invoice_count,
               COALESCE(sum(grand_total), 0) AS grand_total,
               COALESCE(sum(paid_amount), 0) AS paid_amount,
               COALESCE(sum(outstanding_amount), 0) AS outstanding_amount
        FROM ${view} WHERE ${where}`,
    ]);
    return {
      data: rows,
      total: totals[0].invoice_count,
      page: q.page,
      page_size: q.page_size,
      totals: totals[0],
    };
  }
}

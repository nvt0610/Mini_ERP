import { Injectable, OnModuleInit } from '@nestjs/common';
import { NotificationKind, Prisma } from '@prisma/client';
import { JobsService } from '../../common/jobs/jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';

export const INTEGRITY_CHECK = 'integrity.check';
/** ref_id cố định → chỉ giữ 1 thông báo chưa đọc, không spam mỗi ngày. */
const INTEGRITY_REF = '00000000-0000-4000-8000-00000000a11d';

export interface IntegrityIssue {
  check: string;
  ref: string;
  expected: string;
  actual: string;
}

export interface IntegrityReport {
  checked_at: Date;
  ok: boolean;
  checks: string[];
  issues: IntegrityIssue[];
}

/**
 * Mỗi kiểm tra: số đang lưu (cache/đếm cộng dồn) phải bằng số tính lại từ chứng từ gốc.
 * Lệch = có bug ghi sai hoặc có ai sửa DB tay. Chỉ đọc, không tự sửa.
 */
const CHECKS: { name: string; sql: Prisma.Sql }[] = [
  {
    name: 'Bin = Σ sổ kho',
    sql: Prisma.sql`
      SELECT i.item_code || ' @ ' || w.name AS ref,
             COALESCE(s.qty, 0)::text AS expected, b.actual_qty::text AS actual
      FROM bin b
      JOIN item i ON i.id = b.item_id
      JOIN warehouse w ON w.id = b.warehouse_id
      LEFT JOIN (SELECT item_id, warehouse_id, sum(actual_qty) AS qty
                 FROM stock_ledger_entry WHERE NOT is_cancelled GROUP BY 1, 2) s
        ON s.item_id = b.item_id AND s.warehouse_id = b.warehouse_id
      WHERE b.actual_qty <> COALESCE(s.qty, 0)`,
  },
  {
    name: 'Công nợ Sales Invoice = tổng − phiếu thu',
    sql: Prisma.sql`
      SELECT si.name AS ref, (si.grand_total - COALESCE(p.paid, 0))::text AS expected,
             si.outstanding_amount::text AS actual
      FROM sales_invoice si
      LEFT JOIN (SELECT reference_id, sum(paid_amount) AS paid FROM payment_entry
                 WHERE docstatus = 1 AND reference_doctype = 'Sales Invoice' GROUP BY 1) p
        ON p.reference_id = si.id
      WHERE si.docstatus = 1 AND si.outstanding_amount <> si.grand_total - COALESCE(p.paid, 0)`,
  },
  {
    name: 'Công nợ Purchase Invoice = tổng − phiếu chi',
    sql: Prisma.sql`
      SELECT pi.name AS ref, (pi.grand_total - COALESCE(p.paid, 0))::text AS expected,
             pi.outstanding_amount::text AS actual
      FROM purchase_invoice pi
      LEFT JOIN (SELECT reference_id, sum(paid_amount) AS paid FROM payment_entry
                 WHERE docstatus = 1 AND reference_doctype = 'Purchase Invoice' GROUP BY 1) p
        ON p.reference_id = pi.id
      WHERE pi.docstatus = 1 AND pi.outstanding_amount <> pi.grand_total - COALESCE(p.paid, 0)`,
  },
  {
    name: 'PO received_qty = Σ PR (kể cả phiếu trả)',
    sql: Prisma.sql`
      SELECT po.name || ' dòng ' || l.idx AS ref, COALESCE(r.q, 0)::text AS expected,
             l.received_qty::text AS actual
      FROM purchase_order_item l JOIN purchase_order po ON po.id = l.parent_id
      LEFT JOIN (SELECT x.purchase_order_item_id AS id, sum(x.qty) AS q
                 FROM purchase_receipt_item x JOIN purchase_receipt h ON h.id = x.parent_id
                 WHERE h.docstatus = 1 GROUP BY 1) r ON r.id = l.id
      WHERE po.docstatus = 1 AND l.received_qty <> COALESCE(r.q, 0)`,
  },
  {
    name: 'PO billed_qty = Σ PINV',
    sql: Prisma.sql`
      SELECT po.name || ' dòng ' || l.idx AS ref, COALESCE(r.q, 0)::text AS expected,
             l.billed_qty::text AS actual
      FROM purchase_order_item l JOIN purchase_order po ON po.id = l.parent_id
      LEFT JOIN (SELECT x.purchase_order_item_id AS id, sum(x.qty) AS q
                 FROM purchase_invoice_item x JOIN purchase_invoice h ON h.id = x.parent_id
                 WHERE h.docstatus = 1 GROUP BY 1) r ON r.id = l.id
      WHERE po.docstatus = 1 AND l.billed_qty <> COALESCE(r.q, 0)`,
  },
  {
    name: 'SO delivered_qty = Σ DN (kể cả phiếu trả)',
    sql: Prisma.sql`
      SELECT so.name || ' dòng ' || l.idx AS ref, COALESCE(r.q, 0)::text AS expected,
             l.delivered_qty::text AS actual
      FROM sales_order_item l JOIN sales_order so ON so.id = l.parent_id
      LEFT JOIN (SELECT x.sales_order_item_id AS id, sum(x.qty) AS q
                 FROM delivery_note_item x JOIN delivery_note h ON h.id = x.parent_id
                 WHERE h.docstatus = 1 GROUP BY 1) r ON r.id = l.id
      WHERE so.docstatus = 1 AND l.delivered_qty <> COALESCE(r.q, 0)`,
  },
  {
    name: 'SO billed_qty = Σ SINV',
    sql: Prisma.sql`
      SELECT so.name || ' dòng ' || l.idx AS ref, COALESCE(r.q, 0)::text AS expected,
             l.billed_qty::text AS actual
      FROM sales_order_item l JOIN sales_order so ON so.id = l.parent_id
      LEFT JOIN (SELECT x.sales_order_item_id AS id, sum(x.qty) AS q
                 FROM sales_invoice_item x JOIN sales_invoice h ON h.id = x.parent_id
                 WHERE h.docstatus = 1 GROUP BY 1) r ON r.id = l.id
      WHERE so.docstatus = 1 AND l.billed_qty <> COALESCE(r.q, 0)`,
  },
];

/** Kiểm tra toàn vẹn dữ liệu: chạy 01:00 hằng ngày (BullMQ) hoặc gọi API; lệch → báo ADMIN. */
@Injectable()
export class IntegrityService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly notifications: NotificationService,
  ) {}

  onModuleInit(): void {
    this.jobs.register(INTEGRITY_CHECK, async () => {
      await this.run(true);
    });
    this.jobs.schedule(INTEGRITY_CHECK, '0 1 * * *');
  }

  async run(notify: boolean): Promise<IntegrityReport> {
    const issues: IntegrityIssue[] = [];
    for (const c of CHECKS) {
      const rows = await this.prisma.$queryRaw<Omit<IntegrityIssue, 'check'>[]>(
        c.sql,
      );
      issues.push(
        ...rows.map((r) => ({
          check: c.name,
          ref: r.ref,
          // "1000.00" → "1000": cùng định dạng số với các API khác
          expected: new Prisma.Decimal(r.expected).toString(),
          actual: new Prisma.Decimal(r.actual).toString(),
        })),
      );
    }
    if (notify && issues.length) {
      await this.notifications.notifyRoles([], {
        kind: NotificationKind.DATA_INTEGRITY,
        title: `Dữ liệu không khớp: ${issues.length} chỗ (${[...new Set(issues.map((i) => i.check))].join('; ')}) — xem GET /api/reports/integrity`,
        ref_doctype: 'Integrity',
        ref_id: INTEGRITY_REF,
      });
    }
    return {
      checked_at: new Date(),
      ok: issues.length === 0,
      checks: CHECKS.map((c) => c.name),
      issues,
    };
  }
}

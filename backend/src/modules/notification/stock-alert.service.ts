import { Injectable, OnModuleInit } from '@nestjs/common';
import { NotificationKind, Role } from '@prisma/client';
import { JobsService } from '../../common/jobs/jobs.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationService } from './notification.service';

export const STOCK_CHECK_LOW = 'stock.check-low';

/**
 * Sau khi chứng từ kho (Stock Entry, PR, DN) submit/cancel: Bin nào có tồn < item.min_qty
 * → thông báo STOCK_LOW cho STOCK + ADMIN (Overview 5.8). Payload chỉ có voucher_id.
 */
@Injectable()
export class StockAlertService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly notifications: NotificationService,
  ) {}

  onModuleInit(): void {
    this.jobs.register(STOCK_CHECK_LOW, async (data) => {
      await this.checkVoucher(String(data.voucher_id));
    });
  }

  /** Trả số thông báo đã tạo (để test). */
  async checkVoucher(voucherId: string): Promise<number> {
    const touched = await this.prisma.stockLedgerEntry.findMany({
      where: { voucher_id: voucherId },
      distinct: ['item_id', 'warehouse_id'],
      select: { item_id: true, warehouse_id: true },
    });
    if (touched.length === 0) return 0;
    const bins = await this.prisma.bin.findMany({
      where: {
        OR: touched.map((t) => ({
          item_id: t.item_id,
          warehouse_id: t.warehouse_id,
        })),
        item: { min_qty: { gt: 0 } },
      },
      include: {
        item: { select: { item_code: true, min_qty: true } },
        warehouse: { select: { name: true } },
      },
    });
    let created = 0;
    for (const b of bins) {
      if (!b.actual_qty.lt(b.item.min_qty)) continue;
      created += await this.notifications.notifyRoles([Role.STOCK], {
        kind: NotificationKind.STOCK_LOW,
        title: `Tồn thấp: ${b.item.item_code} tại ${b.warehouse.name} còn ${b.actual_qty.toString()} (tối thiểu ${b.item.min_qty.toString()})`,
        ref_doctype: 'Bin',
        ref_id: b.id,
      });
    }
    return created;
  }
}

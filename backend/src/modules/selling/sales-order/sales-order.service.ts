import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RequestContext } from '../../../common/context/request-context';
import {
  assertDocStatus,
  DocStatus,
  lockDoc,
  nextDocName,
} from '../../../common/document/document';
import {
  lineMasterErrors,
  loadMasters,
} from '../../../common/document/masters';
import { grandTotal, lineAmount } from '../../../common/document/status';
import { contains, pageArgs } from '../../../common/dto/list-query.dto';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import { SalesOrderStatus } from '../../../common/erp-enums';
import { businessToday } from '../../../common/time';
import { PrismaService } from '../../../prisma/prisma.service';
import { SellingListQueryDto, SalesOrderDto } from '../selling.dto';
import {
  soInclude,
  SalesOrderRow,
  recomputeSalesOrders,
  customerErrors,
} from '../selling.shared';

type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;
const LABEL = 'Sales Order';

/** Sales Order — xác nhận đơn bán, chưa đổi kho/tiền (Overview 5.6). */
@Injectable()
export class SalesOrderService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: SellingListQueryDto): Promise<Paginated<SalesOrderRow>> {
    const where: Prisma.SalesOrderWhereInput = {
      ...(q.q ? { name: contains(q.q) } : {}),
      ...(q.customer_id ? { customer_id: q.customer_id } : {}),
      ...(q.docstatus !== undefined ? { docstatus: q.docstatus } : {}),
      ...(q.status ? { status: q.status } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.salesOrder.findMany({
        where,
        include: soInclude,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.salesOrder.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }

  async get(id: string): Promise<SalesOrderRow> {
    const row = await this.prisma.salesOrder.findUnique({
      where: { id },
      include: soInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    return row;
  }

  async create(dto: SalesOrderDto): Promise<SalesOrderRow> {
    const id = await this.prisma.$transaction(async (tx) => {
      const data = await this.prepare(tx, dto);
      const so = await tx.salesOrder.create({
        data: {
          ...data.header,
          name: await nextDocName(tx, 'SO-'),
          created_by: RequestContext.userId,
          items: { create: data.lines },
        },
      });
      return so.id;
    });
    return this.get(id);
  }

  async update(id: string, dto: SalesOrderDto): Promise<SalesOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_order', id, LABEL),
        DocStatus.DRAFT,
        'sửa',
      );
      const data = await this.prepare(tx, dto);
      await tx.salesOrderItem.deleteMany({ where: { parent_id: id } });
      await tx.salesOrder.update({
        where: { id },
        data: { ...data.header, items: { create: data.lines } },
      });
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_order', id, LABEL),
        DocStatus.DRAFT,
        'xoá',
      );
      await tx.salesOrder.delete({ where: { id } });
    });
  }

  async submit(id: string): Promise<SalesOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_order', id, LABEL),
        DocStatus.DRAFT,
        'submit',
      );
      const so = await tx.salesOrder.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
      // Master có thể đã bị disable từ lúc lưu Draft.
      const m = await loadMasters(
        tx,
        so.items.map((l) => l.item_id),
        so.items.map((l) => l.warehouse_id),
      );
      const errors = [
        ...(await customerErrors(tx, so.customer_id)),
        ...so.items.flatMap((l) =>
          lineMasterErrors(`Dòng ${l.idx}`, m, l.item_id, l.warehouse_id),
        ),
      ];
      if (errors.length) throw new BadRequestException(errors);

      await tx.salesOrder.update({
        where: { id },
        data: {
          docstatus: DocStatus.SUBMITTED,
          status: SalesOrderStatus.TO_DELIVER_AND_BILL,
          posting_date: businessToday(),
          updated_by: RequestContext.userId,
        },
      });
      await recomputeSalesOrders(tx, [id]);
    });
    return this.get(id);
  }

  /** Chặn nếu đã có DN / SINV submitted lấy từ SO này. */
  async cancel(id: string): Promise<SalesOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_order', id, LABEL),
        DocStatus.SUBMITTED,
        'cancel',
      );
      const [dns, sinvs] = await Promise.all([
        tx.deliveryNote.findMany({
          where: {
            docstatus: 1,
            items: { some: { sales_order_item: { parent_id: id } } },
          },
          select: { name: true },
        }),
        tx.salesInvoice.findMany({
          where: {
            docstatus: 1,
            items: { some: { sales_order_item: { parent_id: id } } },
          },
          select: { name: true },
        }),
      ]);
      const blockers = [...dns, ...sinvs].map((d) => d.name);
      if (blockers.length) {
        throw new ConflictException(
          `Không thể cancel: còn chứng từ đã submit lấy từ SO này (${blockers.join(', ')}) — cancel chúng trước`,
        );
      }
      await tx.salesOrder.update({
        where: { id },
        data: {
          docstatus: DocStatus.CANCELLED,
          status: SalesOrderStatus.CANCELLED,
          updated_by: RequestContext.userId,
        },
      });
    });
    return this.get(id);
  }

  /** Đóng SO: không giao/lên hoá đơn tiếp (vd. khách huỷ phần còn lại, trả hàng để hoàn tiền). */
  async close(id: string): Promise<SalesOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_order', id, LABEL),
        DocStatus.SUBMITTED,
        'đóng',
      );
      const so = await tx.salesOrder.findUniqueOrThrow({ where: { id } });
      if (
        so.status === SalesOrderStatus.CLOSED ||
        so.status === SalesOrderStatus.COMPLETED
      ) {
        throw new ConflictException(
          `SO đang ở trạng thái ${so.status}, không cần đóng`,
        );
      }
      await tx.salesOrder.update({
        where: { id },
        data: {
          status: SalesOrderStatus.CLOSED,
          updated_by: RequestContext.userId,
        },
      });
    });
    return this.get(id);
  }

  async reopen(id: string): Promise<SalesOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_order', id, LABEL),
        DocStatus.SUBMITTED,
        'mở lại',
      );
      const so = await tx.salesOrder.findUniqueOrThrow({ where: { id } });
      if (so.status !== SalesOrderStatus.CLOSED) {
        throw new ConflictException('Chỉ mở lại được SO đang Closed');
      }
      // Bỏ Closed rồi để recompute quyết định status theo tiến độ.
      await tx.salesOrder.update({
        where: { id },
        data: { status: SalesOrderStatus.TO_DELIVER_AND_BILL },
      });
      await recomputeSalesOrders(tx, [id]);
    });
    return this.get(id);
  }

  private async prepare(tx: Tx, dto: SalesOrderDto) {
    const m = await loadMasters(
      tx,
      dto.items.map((l) => l.item_id),
      dto.items.map((l) => l.warehouse_id),
    );
    const errors = await customerErrors(tx, dto.customer_id);
    const actor = RequestContext.userId;
    const lines = dto.items.map((l, i) => {
      const row = `Dòng ${i + 1}`;
      errors.push(...lineMasterErrors(row, m, l.item_id, l.warehouse_id));
      const qty = new D(l.qty);
      if (!qty.gt(0)) errors.push(`${row}: qty phải > 0`);
      const rate =
        l.rate !== undefined
          ? new D(l.rate)
          : (m.items.get(l.item_id)?.standard_selling_rate ?? new D(0));
      return {
        idx: i + 1,
        item_id: l.item_id,
        warehouse_id: l.warehouse_id,
        qty,
        rate,
        amount: lineAmount(qty, rate),
        created_by: actor,
        updated_by: actor,
      };
    });
    if (errors.length) throw new BadRequestException(errors);
    return {
      header: {
        customer_id: dto.customer_id,
        posting_date: businessToday(),
        delivery_date: dto.delivery_date
          ? new Date(`${dto.delivery_date}T00:00:00Z`)
          : null,
        grand_total: grandTotal(lines),
        updated_by: actor,
      },
      lines,
    };
  }
}

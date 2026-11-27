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
import { PurchaseOrderStatus } from '../../../common/erp-enums';
import { businessToday } from '../../../common/time';
import { PrismaService } from '../../../prisma/prisma.service';
import { BuyingListQueryDto, PurchaseOrderDto } from '../buying.dto';
import {
  poInclude,
  PurchaseOrderRow,
  recomputePurchaseOrders,
  supplierErrors,
} from '../buying.shared';

type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;
const LABEL = 'Purchase Order';

/** Purchase Order — cam kết mua, chưa đổi kho/tiền (Overview 5.5). */
@Injectable()
export class PurchaseOrderService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: BuyingListQueryDto): Promise<Paginated<PurchaseOrderRow>> {
    const where: Prisma.PurchaseOrderWhereInput = {
      ...(q.q ? { name: contains(q.q) } : {}),
      ...(q.supplier_id ? { supplier_id: q.supplier_id } : {}),
      ...(q.docstatus !== undefined ? { docstatus: q.docstatus } : {}),
      ...(q.status ? { status: q.status } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where,
        include: poInclude,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }

  async get(id: string): Promise<PurchaseOrderRow> {
    const row = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: poInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    return row;
  }

  async create(dto: PurchaseOrderDto): Promise<PurchaseOrderRow> {
    const id = await this.prisma.$transaction(async (tx) => {
      const data = await this.prepare(tx, dto);
      const po = await tx.purchaseOrder.create({
        data: {
          ...data.header,
          name: await nextDocName(tx, 'PO-'),
          created_by: RequestContext.userId,
          items: { create: data.lines },
        },
      });
      return po.id;
    });
    return this.get(id);
  }

  async update(id: string, dto: PurchaseOrderDto): Promise<PurchaseOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_order', id, LABEL),
        DocStatus.DRAFT,
        'sửa',
      );
      const data = await this.prepare(tx, dto);
      await tx.purchaseOrderItem.deleteMany({ where: { parent_id: id } });
      await tx.purchaseOrder.update({
        where: { id },
        data: { ...data.header, items: { create: data.lines } },
      });
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_order', id, LABEL),
        DocStatus.DRAFT,
        'xoá',
      );
      await tx.purchaseOrder.delete({ where: { id } });
    });
  }

  async submit(id: string): Promise<PurchaseOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_order', id, LABEL),
        DocStatus.DRAFT,
        'submit',
      );
      const po = await tx.purchaseOrder.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
      // Master có thể đã bị disable từ lúc lưu Draft.
      const m = await loadMasters(
        tx,
        po.items.map((l) => l.item_id),
        po.items.map((l) => l.warehouse_id),
      );
      const errors = [
        ...(await supplierErrors(tx, po.supplier_id)),
        ...po.items.flatMap((l) =>
          lineMasterErrors(`Dòng ${l.idx}`, m, l.item_id, l.warehouse_id),
        ),
      ];
      if (errors.length) throw new BadRequestException(errors);

      await tx.purchaseOrder.update({
        where: { id },
        data: {
          docstatus: DocStatus.SUBMITTED,
          status: PurchaseOrderStatus.TO_RECEIVE_AND_BILL,
          posting_date: businessToday(),
          updated_by: RequestContext.userId,
        },
      });
      await recomputePurchaseOrders(tx, [id]);
    });
    return this.get(id);
  }

  /** Chặn nếu đã có PR / PINV submitted lấy từ PO này. */
  async cancel(id: string): Promise<PurchaseOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_order', id, LABEL),
        DocStatus.SUBMITTED,
        'cancel',
      );
      const [prs, pinvs] = await Promise.all([
        tx.purchaseReceipt.findMany({
          where: {
            docstatus: 1,
            items: { some: { purchase_order_item: { parent_id: id } } },
          },
          select: { name: true },
        }),
        tx.purchaseInvoice.findMany({
          where: {
            docstatus: 1,
            items: { some: { purchase_order_item: { parent_id: id } } },
          },
          select: { name: true },
        }),
      ]);
      const blockers = [...prs, ...pinvs].map((d) => d.name);
      if (blockers.length) {
        throw new ConflictException(
          `Không thể cancel: còn chứng từ đã submit lấy từ PO này (${blockers.join(', ')}) — cancel chúng trước`,
        );
      }
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          docstatus: DocStatus.CANCELLED,
          status: PurchaseOrderStatus.CANCELLED,
          updated_by: RequestContext.userId,
        },
      });
    });
    return this.get(id);
  }

  /** Đóng PO: không nhận/lên hoá đơn tiếp (vd. NCC không giao nốt, trả hàng để hoàn tiền). */
  async close(id: string): Promise<PurchaseOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_order', id, LABEL),
        DocStatus.SUBMITTED,
        'đóng',
      );
      const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
      if (
        po.status === PurchaseOrderStatus.CLOSED ||
        po.status === PurchaseOrderStatus.COMPLETED
      ) {
        throw new ConflictException(
          `PO đang ở trạng thái ${po.status}, không cần đóng`,
        );
      }
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: PurchaseOrderStatus.CLOSED,
          updated_by: RequestContext.userId,
        },
      });
    });
    return this.get(id);
  }

  async reopen(id: string): Promise<PurchaseOrderRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_order', id, LABEL),
        DocStatus.SUBMITTED,
        'mở lại',
      );
      const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
      if (po.status !== PurchaseOrderStatus.CLOSED) {
        throw new ConflictException('Chỉ mở lại được PO đang Closed');
      }
      // Bỏ Closed rồi để recompute quyết định status theo tiến độ.
      await tx.purchaseOrder.update({
        where: { id },
        data: { status: PurchaseOrderStatus.TO_RECEIVE_AND_BILL },
      });
      await recomputePurchaseOrders(tx, [id]);
    });
    return this.get(id);
  }

  private async prepare(tx: Tx, dto: PurchaseOrderDto) {
    const m = await loadMasters(
      tx,
      dto.items.map((l) => l.item_id),
      dto.items.map((l) => l.warehouse_id),
    );
    const errors = await supplierErrors(tx, dto.supplier_id);
    const actor = RequestContext.userId;
    const lines = dto.items.map((l, i) => {
      const row = `Dòng ${i + 1}`;
      errors.push(...lineMasterErrors(row, m, l.item_id, l.warehouse_id));
      const qty = new D(l.qty);
      if (!qty.gt(0)) errors.push(`${row}: qty phải > 0`);
      const rate =
        l.rate !== undefined
          ? new D(l.rate)
          : (m.items.get(l.item_id)?.standard_buying_rate ?? new D(0));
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
        supplier_id: dto.supplier_id,
        posting_date: businessToday(),
        schedule_date: dto.schedule_date
          ? new Date(`${dto.schedule_date}T00:00:00Z`)
          : null,
        grand_total: grandTotal(lines),
        updated_by: actor,
      },
      lines,
    };
  }
}

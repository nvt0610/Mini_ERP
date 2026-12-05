import { docWhere } from '../../../common/dto/doc-list-query.dto';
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
  lockDocs,
  nextDocName,
} from '../../../common/document/document';
import {
  lineMasterErrors,
  loadMasters,
  sumBy,
} from '../../../common/document/masters';
import {
  grandTotal,
  invoiceStatus,
  lineAmount,
} from '../../../common/document/status';
import { pageArgs } from '../../../common/dto/list-query.dto';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import {
  InvoiceDoctype,
  InvoiceStatus,
  SalesOrderStatus,
} from '../../../common/erp-enums';
import { businessToday } from '../../../common/time';
import { PrismaService } from '../../../prisma/prisma.service';
import { SalesInvoiceListQueryDto, SalesInvoiceDto } from '../selling.dto';
import {
  sinvInclude,
  SalesInvoiceRow,
  recomputeSalesOrders,
  recomputeDeliveryNotes,
  customerErrors,
} from '../selling.shared';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const LABEL = 'Sales Invoice';

/**
 * Sales Invoice — doanh thu + công nợ phải thu (outstanding_amount). Không đụng kho
 * (không có Update Stock trên invoice). Tạo từ DN; dòng giữ link cả DN lẫn SO.
 */
@Injectable()
export class SalesInvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: SalesInvoiceListQueryDto): Promise<Paginated<SalesInvoiceRow>> {
    const where: Prisma.SalesInvoiceWhereInput = {
      ...docWhere(q),
      ...(q.customer_id ? { customer_id: q.customer_id } : {}),
      ...(q.outstanding ? { docstatus: 1, outstanding_amount: { gt: 0 } } : {}),
      AND: [
        ...(q.sales_order_id
          ? [
              {
                items: {
                  some: { sales_order_item: { parent_id: q.sales_order_id } },
                },
              },
            ]
          : []),
        ...(q.delivery_note_id
          ? [
              {
                items: {
                  some: {
                    delivery_note_item: { parent_id: q.delivery_note_id },
                  },
                },
              },
            ]
          : []),
      ],
    };
    const [data, total] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where,
        include: sinvInclude,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.salesInvoice.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }

  async get(id: string): Promise<SalesInvoiceRow> {
    const row = await this.prisma.salesInvoice.findUnique({
      where: { id },
      include: sinvInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    return row;
  }

  async create(dto: SalesInvoiceDto): Promise<SalesInvoiceRow> {
    const id = await this.prisma.$transaction(async (tx) => {
      const data = await this.prepare(tx, dto);
      const inv = await tx.salesInvoice.create({
        data: {
          ...data.header,
          name: await nextDocName(tx, 'SINV-'),
          created_by: RequestContext.userId,
          items: { create: data.lines },
        },
      });
      return inv.id;
    });
    return this.get(id);
  }

  /** Tạo hoá đơn Draft từ phiếu giao: mỗi dòng = phần chưa lên hoá đơn (qty − billed_qty). */
  async createFromDeliveryNote(dnId: string): Promise<SalesInvoiceRow> {
    const dn = await this.prisma.deliveryNote.findUnique({
      where: { id: dnId },
      include: { items: { orderBy: { idx: 'asc' } } },
    });
    if (!dn) throw new NotFoundException('Không tìm thấy Delivery Note');
    if (dn.docstatus !== DocStatus.SUBMITTED || dn.is_return) {
      throw new ConflictException(
        'Chỉ lập hoá đơn từ phiếu giao (không phải phiếu trả) đã submit',
      );
    }
    const items = dn.items
      .map((l) => ({ l, remaining: l.qty.minus(l.billed_qty) }))
      .filter((x) => x.remaining.gt(0))
      .map(({ l, remaining }) => ({
        item_id: l.item_id,
        qty: remaining.toString(),
        rate: l.rate.toString(),
        delivery_note_item_id: l.id,
      }));
    if (items.length === 0)
      throw new ConflictException('Phiếu giao đã lên hoá đơn đủ');
    return this.create({ customer_id: dn.customer_id, items });
  }

  async update(id: string, dto: SalesInvoiceDto): Promise<SalesInvoiceRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_invoice', id, LABEL),
        DocStatus.DRAFT,
        'sửa',
      );
      const data = await this.prepare(tx, dto);
      await tx.salesInvoiceItem.deleteMany({ where: { parent_id: id } });
      await tx.salesInvoice.update({
        where: { id },
        data: { ...data.header, items: { create: data.lines } },
      });
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_invoice', id, LABEL),
        DocStatus.DRAFT,
        'xoá',
      );
      await tx.salesInvoice.delete({ where: { id } });
    });
  }

  async submit(id: string): Promise<SalesInvoiceRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_invoice', id, LABEL),
        DocStatus.DRAFT,
        'submit',
      );
      const inv = await tx.salesInvoice.findUniqueOrThrow({
        where: { id },
        include: { items: { orderBy: { idx: 'asc' } } },
      });
      const m = await loadMasters(
        tx,
        inv.items.map((l) => l.item_id),
        [],
      );
      const errors = [
        ...(await customerErrors(tx, inv.customer_id)),
        ...inv.items.flatMap((l) =>
          lineMasterErrors(`Dòng ${l.idx}`, m, l.item_id),
        ),
      ];

      // Lock DN rồi SO (thứ tự: SINV → DN → SO), đọc lại dòng DN mới nhất.
      const dnLines = await this.lockSources(
        tx,
        inv.items.map((l) => l.delivery_note_item_id),
      );
      const want = sumBy(
        inv.items,
        (l) => l.delivery_note_item_id,
        (l) => l.qty,
      );
      for (const l of inv.items) {
        if (!l.delivery_note_item_id) continue;
        const dn = dnLines.get(l.delivery_note_item_id);
        const row = `Dòng ${l.idx}`;
        if (!dn) {
          errors.push(`${row}: dòng phiếu giao không tồn tại`);
          continue;
        }
        if (dn.parent.docstatus !== DocStatus.SUBMITTED)
          errors.push(`${row}: ${dn.parent.name} chưa submit hoặc đã huỷ`);
        if (dn.parent.is_return)
          errors.push(`${row}: không lập hoá đơn từ phiếu trả`);
        if (dn.parent.customer_id !== inv.customer_id)
          errors.push(`${row}: ${dn.parent.name} của khách hàng khác`);
        if (dn.item_id !== l.item_id)
          errors.push(`${row}: item khác với dòng phiếu giao`);
        const so = dn.sales_order_item?.parent;
        if (so?.status === SalesOrderStatus.CLOSED)
          errors.push(`${row}: ${so.name} đã đóng`);
        const remaining = dn.qty.minus(dn.billed_qty);
        const total = want.get(dn.id)!;
        if (total.gt(remaining)) {
          errors.push(
            `${row}: lên hoá đơn ${total.toString()} vượt phần chưa lên ${remaining.toString()} của ${dn.parent.name}`,
          );
        }
      }
      if (errors.length) throw new BadRequestException(errors);

      await this.applyBilling(tx, inv.items, dnLines, 1);
      const today = businessToday();
      await tx.salesInvoice.update({
        where: { id },
        data: {
          docstatus: DocStatus.SUBMITTED,
          posting_date: today,
          outstanding_amount: inv.grand_total,
          status: invoiceStatus({
            grand_total: inv.grand_total,
            outstanding_amount: inv.grand_total,
            due_date: inv.due_date,
            today,
          }),
          updated_by: RequestContext.userId,
        },
      });
    });
    return this.get(id);
  }

  /** Chặn nếu đã có Payment Entry submitted trả cho hoá đơn này. */
  async cancel(id: string): Promise<SalesInvoiceRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'sales_invoice', id, LABEL),
        DocStatus.SUBMITTED,
        'cancel',
      );
      const payments = await tx.paymentEntry.findMany({
        where: {
          docstatus: 1,
          reference_doctype: InvoiceDoctype.SALES_INVOICE,
          reference_id: id,
        },
        select: { name: true },
      });
      if (payments.length) {
        throw new ConflictException(
          `Không thể cancel: đã có phiếu thu (${payments.map((p) => p.name).join(', ')}) — cancel chúng trước`,
        );
      }
      const inv = await tx.salesInvoice.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
      const dnLines = await this.lockSources(
        tx,
        inv.items.map((l) => l.delivery_note_item_id),
      );
      await this.applyBilling(tx, inv.items, dnLines, -1);
      await tx.salesInvoice.update({
        where: { id },
        data: {
          docstatus: DocStatus.CANCELLED,
          status: InvoiceStatus.CANCELLED,
          outstanding_amount: 0,
          updated_by: RequestContext.userId,
        },
      });
    });
    return this.get(id);
  }

  /** Cộng (+1) hoặc trừ (−1) billed_qty trên dòng DN và dòng SO, rồi tính lại per_billed / status. */
  private async applyBilling(
    tx: Tx,
    lines: {
      delivery_note_item_id: string | null;
      sales_order_item_id: string | null;
      qty: Decimal;
    }[],
    dnLines: Map<string, DnLine>,
    sign: 1 | -1,
  ): Promise<void> {
    const op = (q: Decimal) => (sign > 0 ? { increment: q } : { decrement: q });
    for (const [dnItemId, qty] of sumBy(
      lines,
      (l) => l.delivery_note_item_id,
      (l) => l.qty,
    )) {
      await tx.deliveryNoteItem.update({
        where: { id: dnItemId },
        data: { billed_qty: op(qty) },
      });
    }
    for (const [soItemId, qty] of sumBy(
      lines,
      (l) => l.sales_order_item_id,
      (l) => l.qty,
    )) {
      await tx.salesOrderItem.update({
        where: { id: soItemId },
        data: { billed_qty: op(qty) },
      });
    }
    const dnIds = [...dnLines.values()].map((l) => l.parent_id);
    const soIds = (
      await tx.salesOrderItem.findMany({
        where: {
          id: {
            in: lines
              .map((l) => l.sales_order_item_id)
              .filter((x): x is string => !!x),
          },
        },
        select: { parent_id: true },
      })
    ).map((l) => l.parent_id);
    await recomputeDeliveryNotes(tx, dnIds);
    await recomputeSalesOrders(tx, soIds);
  }

  /** Lock DN rồi SO liên quan (thứ tự id cố định), trả dòng DN mới nhất. */
  private async lockSources(tx: Tx, dnItemIds: (string | null)[]) {
    const ids = [...new Set(dnItemIds.filter((x): x is string => !!x))];
    if (ids.length === 0) return new Map<string, DnLine>();
    const first = await tx.deliveryNoteItem.findMany({
      where: { id: { in: ids } },
      select: {
        parent_id: true,
        sales_order_item: { select: { parent_id: true } },
      },
    });
    await lockDocs(
      tx,
      'delivery_note',
      first.map((r) => r.parent_id),
      'Delivery Note',
    );
    await lockDocs(
      tx,
      'sales_order',
      first.map((r) => r.sales_order_item?.parent_id),
      'Sales Order',
    );
    const rows = await tx.deliveryNoteItem.findMany({
      where: { id: { in: ids } },
      include: {
        parent: {
          select: {
            name: true,
            docstatus: true,
            is_return: true,
            customer_id: true,
          },
        },
        sales_order_item: {
          select: { parent: { select: { name: true, status: true } } },
        },
      },
    });
    return new Map(rows.map((r) => [r.id, r]));
  }

  private async prepare(tx: Tx, dto: SalesInvoiceDto) {
    const m = await loadMasters(
      tx,
      dto.items.map((l) => l.item_id),
      [],
    );
    const errors = await customerErrors(tx, dto.customer_id);
    const dnLines = new Map(
      (
        await tx.deliveryNoteItem.findMany({
          where: {
            id: {
              in: dto.items
                .map((l) => l.delivery_note_item_id)
                .filter((x): x is string => !!x),
            },
          },
          include: {
            parent: {
              select: { customer_id: true, docstatus: true, is_return: true },
            },
          },
        })
      ).map((l) => [l.id, l]),
    );
    const actor = RequestContext.userId;
    const lines = dto.items.map((l, i) => {
      const row = `Dòng ${i + 1}`;
      errors.push(...lineMasterErrors(row, m, l.item_id));
      const qty = new D(l.qty);
      if (!qty.gt(0)) errors.push(`${row}: qty phải > 0`);
      const dn = l.delivery_note_item_id
        ? dnLines.get(l.delivery_note_item_id)
        : undefined;
      if (l.delivery_note_item_id) {
        if (!dn) errors.push(`${row}: dòng phiếu giao không tồn tại`);
        else {
          if (dn.item_id !== l.item_id)
            errors.push(`${row}: item khác với dòng phiếu giao`);
          if (dn.parent.customer_id !== dto.customer_id)
            errors.push(`${row}: phiếu giao của khách hàng khác`);
          if (
            dn.parent.docstatus !== DocStatus.SUBMITTED ||
            dn.parent.is_return
          ) {
            errors.push(
              `${row}: phiếu giao chưa submit, đã huỷ hoặc là phiếu trả`,
            );
          }
        }
      }
      const rate: Decimal =
        l.rate !== undefined
          ? new D(l.rate)
          : (dn?.rate ??
            m.items.get(l.item_id)?.standard_selling_rate ??
            new D(0));
      return {
        idx: i + 1,
        item_id: l.item_id,
        qty,
        rate,
        amount: lineAmount(qty, rate),
        delivery_note_item_id: l.delivery_note_item_id ?? null,
        // Dòng hoá đơn giữ link cả dòng SO (lấy từ dòng DN) — Schema "Ghi chú thiết kế".
        sales_order_item_id: dn?.sales_order_item_id ?? null,
        created_by: actor,
        updated_by: actor,
      };
    });
    if (errors.length) throw new BadRequestException(errors);
    return {
      header: {
        customer_id: dto.customer_id,
        posting_date: businessToday(),
        due_date: dto.due_date ? new Date(`${dto.due_date}T00:00:00Z`) : null,
        grand_total: grandTotal(lines),
        updated_by: actor,
      },
      lines,
    };
  }
}

type DnLine = Prisma.DeliveryNoteItemGetPayload<{
  include: {
    parent: {
      select: {
        name: true;
        docstatus: true;
        is_return: true;
        customer_id: true;
      };
    };
    sales_order_item: {
      select: { parent: { select: { name: true; status: true } } };
    };
  };
}>;

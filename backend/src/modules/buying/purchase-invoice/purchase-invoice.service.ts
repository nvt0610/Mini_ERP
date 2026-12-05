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
  PurchaseOrderStatus,
} from '../../../common/erp-enums';
import { businessToday } from '../../../common/time';
import { PrismaService } from '../../../prisma/prisma.service';
import { PurchaseInvoiceListQueryDto, PurchaseInvoiceDto } from '../buying.dto';
import {
  pinvInclude,
  PurchaseInvoiceRow,
  recomputePurchaseOrders,
  recomputePurchaseReceipts,
  supplierErrors,
} from '../buying.shared';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const LABEL = 'Purchase Invoice';

/**
 * Purchase Invoice — ghi nhận công nợ phải trả (outstanding_amount). Không đụng kho
 * (không có Update Stock trên invoice). Tạo từ PR; dòng giữ link cả PR lẫn PO.
 */
@Injectable()
export class PurchaseInvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    q: PurchaseInvoiceListQueryDto,
  ): Promise<Paginated<PurchaseInvoiceRow>> {
    const where: Prisma.PurchaseInvoiceWhereInput = {
      ...docWhere(q),
      ...(q.supplier_id ? { supplier_id: q.supplier_id } : {}),
      ...(q.outstanding ? { docstatus: 1, outstanding_amount: { gt: 0 } } : {}),
      AND: [
        ...(q.purchase_order_id
          ? [
              {
                items: {
                  some: {
                    purchase_order_item: { parent_id: q.purchase_order_id },
                  },
                },
              },
            ]
          : []),
        ...(q.purchase_receipt_id
          ? [
              {
                items: {
                  some: {
                    purchase_receipt_item: {
                      parent_id: q.purchase_receipt_id,
                    },
                  },
                },
              },
            ]
          : []),
      ],
    };
    const [data, total] = await Promise.all([
      this.prisma.purchaseInvoice.findMany({
        where,
        include: pinvInclude,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.purchaseInvoice.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }

  async get(id: string): Promise<PurchaseInvoiceRow> {
    const row = await this.prisma.purchaseInvoice.findUnique({
      where: { id },
      include: pinvInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    return row;
  }

  async create(dto: PurchaseInvoiceDto): Promise<PurchaseInvoiceRow> {
    const id = await this.prisma.$transaction(async (tx) => {
      const data = await this.prepare(tx, dto);
      const inv = await tx.purchaseInvoice.create({
        data: {
          ...data.header,
          name: await nextDocName(tx, 'PINV-'),
          created_by: RequestContext.userId,
          items: { create: data.lines },
        },
      });
      return inv.id;
    });
    return this.get(id);
  }

  /** Tạo hoá đơn Draft từ phiếu nhập: mỗi dòng = phần chưa lên hoá đơn (qty − billed_qty). */
  async createFromPurchaseReceipt(prId: string): Promise<PurchaseInvoiceRow> {
    const pr = await this.prisma.purchaseReceipt.findUnique({
      where: { id: prId },
      include: { items: { orderBy: { idx: 'asc' } } },
    });
    if (!pr) throw new NotFoundException('Không tìm thấy Purchase Receipt');
    if (pr.docstatus !== DocStatus.SUBMITTED || pr.is_return) {
      throw new ConflictException(
        'Chỉ lập hoá đơn từ phiếu nhập (không phải phiếu trả) đã submit',
      );
    }
    const items = pr.items
      .map((l) => ({ l, remaining: l.qty.minus(l.billed_qty) }))
      .filter((x) => x.remaining.gt(0))
      .map(({ l, remaining }) => ({
        item_id: l.item_id,
        qty: remaining.toString(),
        rate: l.rate.toString(),
        purchase_receipt_item_id: l.id,
      }));
    if (items.length === 0)
      throw new ConflictException('Phiếu nhập đã lên hoá đơn đủ');
    return this.create({ supplier_id: pr.supplier_id, items });
  }

  async update(
    id: string,
    dto: PurchaseInvoiceDto,
  ): Promise<PurchaseInvoiceRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_invoice', id, LABEL),
        DocStatus.DRAFT,
        'sửa',
      );
      const data = await this.prepare(tx, dto);
      await tx.purchaseInvoiceItem.deleteMany({ where: { parent_id: id } });
      await tx.purchaseInvoice.update({
        where: { id },
        data: { ...data.header, items: { create: data.lines } },
      });
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_invoice', id, LABEL),
        DocStatus.DRAFT,
        'xoá',
      );
      await tx.purchaseInvoice.delete({ where: { id } });
    });
  }

  async submit(id: string): Promise<PurchaseInvoiceRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_invoice', id, LABEL),
        DocStatus.DRAFT,
        'submit',
      );
      const inv = await tx.purchaseInvoice.findUniqueOrThrow({
        where: { id },
        include: { items: { orderBy: { idx: 'asc' } } },
      });
      const m = await loadMasters(
        tx,
        inv.items.map((l) => l.item_id),
        [],
      );
      const errors = [
        ...(await supplierErrors(tx, inv.supplier_id)),
        ...inv.items.flatMap((l) =>
          lineMasterErrors(`Dòng ${l.idx}`, m, l.item_id),
        ),
      ];

      // Lock PR rồi PO (thứ tự: PINV → PR → PO), đọc lại dòng PR mới nhất.
      const prLines = await this.lockSources(
        tx,
        inv.items.map((l) => l.purchase_receipt_item_id),
      );
      const want = sumBy(
        inv.items,
        (l) => l.purchase_receipt_item_id,
        (l) => l.qty,
      );
      for (const l of inv.items) {
        if (!l.purchase_receipt_item_id) continue;
        const pr = prLines.get(l.purchase_receipt_item_id);
        const row = `Dòng ${l.idx}`;
        if (!pr) {
          errors.push(`${row}: dòng phiếu nhập không tồn tại`);
          continue;
        }
        if (pr.parent.docstatus !== DocStatus.SUBMITTED)
          errors.push(`${row}: ${pr.parent.name} chưa submit hoặc đã huỷ`);
        if (pr.parent.is_return)
          errors.push(`${row}: không lập hoá đơn từ phiếu trả`);
        if (pr.parent.supplier_id !== inv.supplier_id)
          errors.push(`${row}: ${pr.parent.name} của nhà cung cấp khác`);
        if (pr.item_id !== l.item_id)
          errors.push(`${row}: item khác với dòng phiếu nhập`);
        const po = pr.purchase_order_item?.parent;
        if (po?.status === PurchaseOrderStatus.CLOSED)
          errors.push(`${row}: ${po.name} đã đóng`);
        const remaining = pr.qty.minus(pr.billed_qty);
        const total = want.get(pr.id)!;
        if (total.gt(remaining)) {
          errors.push(
            `${row}: lên hoá đơn ${total.toString()} vượt phần chưa lên ${remaining.toString()} của ${pr.parent.name}`,
          );
        }
      }
      if (errors.length) throw new BadRequestException(errors);

      await this.applyBilling(tx, inv.items, prLines, 1);
      const today = businessToday();
      await tx.purchaseInvoice.update({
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
  async cancel(id: string): Promise<PurchaseInvoiceRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_invoice', id, LABEL),
        DocStatus.SUBMITTED,
        'cancel',
      );
      const payments = await tx.paymentEntry.findMany({
        where: {
          docstatus: 1,
          reference_doctype: InvoiceDoctype.PURCHASE_INVOICE,
          reference_id: id,
        },
        select: { name: true },
      });
      if (payments.length) {
        throw new ConflictException(
          `Không thể cancel: đã có phiếu chi (${payments.map((p) => p.name).join(', ')}) — cancel chúng trước`,
        );
      }
      const inv = await tx.purchaseInvoice.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
      const prLines = await this.lockSources(
        tx,
        inv.items.map((l) => l.purchase_receipt_item_id),
      );
      await this.applyBilling(tx, inv.items, prLines, -1);
      await tx.purchaseInvoice.update({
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

  /** Cộng (+1) hoặc trừ (−1) billed_qty trên dòng PR và dòng PO, rồi tính lại per_billed / status. */
  private async applyBilling(
    tx: Tx,
    lines: {
      purchase_receipt_item_id: string | null;
      purchase_order_item_id: string | null;
      qty: Decimal;
    }[],
    prLines: Map<string, PrLine>,
    sign: 1 | -1,
  ): Promise<void> {
    const op = (q: Decimal) => (sign > 0 ? { increment: q } : { decrement: q });
    for (const [prItemId, qty] of sumBy(
      lines,
      (l) => l.purchase_receipt_item_id,
      (l) => l.qty,
    )) {
      await tx.purchaseReceiptItem.update({
        where: { id: prItemId },
        data: { billed_qty: op(qty) },
      });
    }
    for (const [poItemId, qty] of sumBy(
      lines,
      (l) => l.purchase_order_item_id,
      (l) => l.qty,
    )) {
      await tx.purchaseOrderItem.update({
        where: { id: poItemId },
        data: { billed_qty: op(qty) },
      });
    }
    const prIds = [...prLines.values()].map((l) => l.parent_id);
    const poIds = (
      await tx.purchaseOrderItem.findMany({
        where: {
          id: {
            in: lines
              .map((l) => l.purchase_order_item_id)
              .filter((x): x is string => !!x),
          },
        },
        select: { parent_id: true },
      })
    ).map((l) => l.parent_id);
    await recomputePurchaseReceipts(tx, prIds);
    await recomputePurchaseOrders(tx, poIds);
  }

  /** Lock PR rồi PO liên quan (thứ tự id cố định), trả dòng PR mới nhất. */
  private async lockSources(tx: Tx, prItemIds: (string | null)[]) {
    const ids = [...new Set(prItemIds.filter((x): x is string => !!x))];
    if (ids.length === 0) return new Map<string, PrLine>();
    const first = await tx.purchaseReceiptItem.findMany({
      where: { id: { in: ids } },
      select: {
        parent_id: true,
        purchase_order_item: { select: { parent_id: true } },
      },
    });
    await lockDocs(
      tx,
      'purchase_receipt',
      first.map((r) => r.parent_id),
      'Purchase Receipt',
    );
    await lockDocs(
      tx,
      'purchase_order',
      first.map((r) => r.purchase_order_item?.parent_id),
      'Purchase Order',
    );
    const rows = await tx.purchaseReceiptItem.findMany({
      where: { id: { in: ids } },
      include: {
        parent: {
          select: {
            name: true,
            docstatus: true,
            is_return: true,
            supplier_id: true,
          },
        },
        purchase_order_item: {
          select: { parent: { select: { name: true, status: true } } },
        },
      },
    });
    return new Map(rows.map((r) => [r.id, r]));
  }

  private async prepare(tx: Tx, dto: PurchaseInvoiceDto) {
    const m = await loadMasters(
      tx,
      dto.items.map((l) => l.item_id),
      [],
    );
    const errors = await supplierErrors(tx, dto.supplier_id);
    const prLines = new Map(
      (
        await tx.purchaseReceiptItem.findMany({
          where: {
            id: {
              in: dto.items
                .map((l) => l.purchase_receipt_item_id)
                .filter((x): x is string => !!x),
            },
          },
          include: {
            parent: {
              select: { supplier_id: true, docstatus: true, is_return: true },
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
      const pr = l.purchase_receipt_item_id
        ? prLines.get(l.purchase_receipt_item_id)
        : undefined;
      if (l.purchase_receipt_item_id) {
        if (!pr) errors.push(`${row}: dòng phiếu nhập không tồn tại`);
        else {
          if (pr.item_id !== l.item_id)
            errors.push(`${row}: item khác với dòng phiếu nhập`);
          if (pr.parent.supplier_id !== dto.supplier_id)
            errors.push(`${row}: phiếu nhập của nhà cung cấp khác`);
          if (
            pr.parent.docstatus !== DocStatus.SUBMITTED ||
            pr.parent.is_return
          ) {
            errors.push(
              `${row}: phiếu nhập chưa submit, đã huỷ hoặc là phiếu trả`,
            );
          }
        }
      }
      const rate: Decimal =
        l.rate !== undefined
          ? new D(l.rate)
          : (pr?.rate ??
            m.items.get(l.item_id)?.standard_buying_rate ??
            new D(0));
      return {
        idx: i + 1,
        item_id: l.item_id,
        qty,
        rate,
        amount: lineAmount(qty, rate),
        purchase_receipt_item_id: l.purchase_receipt_item_id ?? null,
        // Dòng hoá đơn giữ link cả dòng PO (lấy từ dòng PR) — Schema "Ghi chú thiết kế".
        purchase_order_item_id: pr?.purchase_order_item_id ?? null,
        created_by: actor,
        updated_by: actor,
      };
    });
    if (errors.length) throw new BadRequestException(errors);
    return {
      header: {
        supplier_id: dto.supplier_id,
        posting_date: businessToday(),
        due_date: dto.due_date ? new Date(`${dto.due_date}T00:00:00Z`) : null,
        grand_total: grandTotal(lines),
        updated_by: actor,
      },
      lines,
    };
  }
}

type PrLine = Prisma.PurchaseReceiptItemGetPayload<{
  include: {
    parent: {
      select: {
        name: true;
        docstatus: true;
        is_return: true;
        supplier_id: true;
      };
    };
    purchase_order_item: {
      select: { parent: { select: { name: true; status: true } } };
    };
  };
}>;

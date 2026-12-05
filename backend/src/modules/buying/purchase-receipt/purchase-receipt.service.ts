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
import { grandTotal, lineAmount } from '../../../common/document/status';
import { pageArgs } from '../../../common/dto/list-query.dto';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import {
  PurchaseOrderStatus,
  StockDocStatus,
  StockVoucherType,
} from '../../../common/erp-enums';
import { businessToday } from '../../../common/time';
import { JobsService } from '../../../common/jobs/jobs.service';
import { STOCK_CHECK_LOW } from '../../notification/stock-alert.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { SleInput, StockLedgerService } from '../../stock/stock-ledger.service';
import {
  PurchaseReceiptListQueryDto,
  MakeReturnDto,
  PurchaseReceiptDto,
} from '../buying.dto';
import {
  prInclude,
  PurchaseReceiptRow,
  recomputePurchaseOrders,
  recomputePurchaseReceipts,
  supplierErrors,
} from '../buying.shared';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const LABEL = 'Purchase Receipt';

/**
 * Purchase Receipt — nhập kho hàng mua (+ phiếu trả hàng mua `is_return`).
 * Luồng PO → PR → PINV, link theo dòng (skill erp-document-lifecycle mục 4).
 */
@Injectable()
export class PurchaseReceiptService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedgerService,
    private readonly jobs: JobsService,
  ) {}

  async list(
    q: PurchaseReceiptListQueryDto,
  ): Promise<Paginated<PurchaseReceiptRow>> {
    const where: Prisma.PurchaseReceiptWhereInput = {
      ...docWhere(q),
      ...(q.supplier_id ? { supplier_id: q.supplier_id } : {}),
      ...(q.purchase_order_id
        ? {
            items: {
              some: {
                purchase_order_item: { parent_id: q.purchase_order_id },
              },
            },
          }
        : {}),
      ...(q.is_return !== undefined ? { is_return: q.is_return } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.purchaseReceipt.findMany({
        where,
        include: prInclude,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.purchaseReceipt.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }

  async get(id: string): Promise<PurchaseReceiptRow> {
    const row = await this.prisma.purchaseReceipt.findUnique({
      where: { id },
      include: prInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    return row;
  }

  async create(dto: PurchaseReceiptDto): Promise<PurchaseReceiptRow> {
    const id = await this.prisma.$transaction(async (tx) => {
      const data = await this.prepare(tx, dto);
      const pr = await tx.purchaseReceipt.create({
        data: {
          ...data.header,
          name: await nextDocName(tx, 'PR-'),
          created_by: RequestContext.userId,
          items: { create: data.lines },
        },
      });
      return pr.id;
    });
    return this.get(id);
  }

  /** Tạo PR Draft từ PO: mỗi dòng = phần chưa nhận (qty − received_qty). */
  async createFromPurchaseOrder(poId: string): Promise<PurchaseReceiptRow> {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: poId },
      include: { items: { orderBy: { idx: 'asc' } } },
    });
    if (!po) throw new NotFoundException('Không tìm thấy Purchase Order');
    if (
      po.docstatus !== DocStatus.SUBMITTED ||
      po.status === PurchaseOrderStatus.CLOSED
    ) {
      throw new ConflictException(
        'Chỉ tạo phiếu nhập từ PO đã submit và chưa đóng',
      );
    }
    const items = po.items
      .map((l) => ({ l, remaining: l.qty.minus(l.received_qty) }))
      .filter((x) => x.remaining.gt(0))
      .map(({ l, remaining }) => ({
        item_id: l.item_id,
        warehouse_id: l.warehouse_id,
        qty: remaining.toString(),
        rate: l.rate.toString(),
        purchase_order_item_id: l.id,
      }));
    if (items.length === 0) throw new ConflictException('PO đã nhận đủ hàng');
    return this.create({ supplier_id: po.supplier_id, items });
  }

  /** Sửa Draft thường (phiếu trả: xoá rồi tạo lại). */
  async update(
    id: string,
    dto: PurchaseReceiptDto,
  ): Promise<PurchaseReceiptRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_receipt', id, LABEL),
        DocStatus.DRAFT,
        'sửa',
      );
      const pr = await tx.purchaseReceipt.findUniqueOrThrow({ where: { id } });
      if (pr.is_return) {
        throw new ConflictException(
          'Phiếu trả hàng không sửa được — xoá rồi tạo lại',
        );
      }
      const data = await this.prepare(tx, dto);
      await tx.purchaseReceiptItem.deleteMany({ where: { parent_id: id } });
      await tx.purchaseReceipt.update({
        where: { id },
        data: { ...data.header, items: { create: data.lines } },
      });
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_receipt', id, LABEL),
        DocStatus.DRAFT,
        'xoá',
      );
      await tx.purchaseReceipt.delete({ where: { id } });
    });
  }

  /**
   * Tạo phiếu trả hàng (Draft) từ PR đã submit. qty lưu số âm, rate & kho theo dòng gốc.
   * Bỏ trống items = trả toàn bộ phần còn lại.
   */
  async makeReturn(
    id: string,
    dto: MakeReturnDto,
  ): Promise<PurchaseReceiptRow> {
    const newId = await this.prisma.$transaction(async (tx) => {
      const orig = await tx.purchaseReceipt.findUnique({
        where: { id },
        include: { items: { orderBy: { idx: 'asc' } } },
      });
      if (!orig) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
      if (orig.docstatus !== DocStatus.SUBMITTED || orig.is_return) {
        throw new ConflictException(
          'Chỉ tạo phiếu trả từ phiếu nhập (không phải phiếu trả) đã submit',
        );
      }
      const byId = new Map(orig.items.map((l) => [l.id, l]));
      const wanted = dto.items
        ? dto.items.map((x) => ({
            line: byId.get(x.return_against_item_id),
            qty: new D(x.qty),
          }))
        : orig.items.map((l) => ({
            line: l,
            qty: l.qty.minus(l.returned_qty),
          }));

      const errors: string[] = [];
      const actor = RequestContext.userId;
      const lines = wanted
        .filter((w) => dto.items || w.qty.gt(0))
        .map((w, i) => {
          const row = `Dòng ${i + 1}`;
          if (!w.line) {
            errors.push(`${row}: dòng gốc không thuộc ${orig.name}`);
            return null;
          }
          if (!w.qty.gt(0)) errors.push(`${row}: qty trả phải > 0`);
          const qty = w.qty.negated();
          return {
            idx: i + 1,
            item_id: w.line.item_id,
            warehouse_id: w.line.warehouse_id,
            qty,
            rate: w.line.rate,
            amount: lineAmount(qty, w.line.rate),
            purchase_order_item_id: w.line.purchase_order_item_id,
            return_against_item_id: w.line.id,
            created_by: actor,
            updated_by: actor,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (errors.length) throw new BadRequestException(errors);
      if (lines.length === 0)
        throw new ConflictException('Phiếu nhập đã trả hết');

      const ret = await tx.purchaseReceipt.create({
        data: {
          name: await nextDocName(tx, 'PR-'),
          supplier_id: orig.supplier_id,
          posting_date: businessToday(),
          is_return: true,
          return_against: orig.id,
          grand_total: grandTotal(lines),
          created_by: actor,
          updated_by: actor,
          items: { create: lines },
        },
      });
      return ret.id;
    });
    return this.get(newId);
  }

  async submit(id: string): Promise<PurchaseReceiptRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_receipt', id, LABEL),
        DocStatus.DRAFT,
        'submit',
      );
      const pr = await tx.purchaseReceipt.findUniqueOrThrow({
        where: { id },
        include: { items: { orderBy: { idx: 'asc' } } },
      });
      if (pr.is_return) await this.submitReturn(tx, pr);
      else await this.submitReceipt(tx, pr);
    });
    await this.jobs.enqueue(STOCK_CHECK_LOW, { voucher_id: id }); // sau commit
    return this.get(id);
  }

  async cancel(id: string): Promise<PurchaseReceiptRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'purchase_receipt', id, LABEL),
        DocStatus.SUBMITTED,
        'cancel',
      );
      const pr = await tx.purchaseReceipt.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
      if (pr.is_return) await this.cancelReturn(tx, pr);
      else await this.cancelReceipt(tx, pr);
    });
    await this.jobs.enqueue(STOCK_CHECK_LOW, { voucher_id: id }); // sau commit
    return this.get(id);
  }

  // ───────────────────────── phiếu nhập thường ─────────────────────────

  private async submitReceipt(tx: Tx, pr: PrWithItems): Promise<void> {
    const errors = await this.masterErrors(tx, pr);
    const poItems = await this.lockPoLines(
      tx,
      pr.items.map((l) => l.purchase_order_item_id),
    );

    // Không nhận vượt phần còn lại của dòng PO (gộp nhiều dòng PR cùng trỏ 1 dòng PO).
    const want = sumBy(
      pr.items,
      (l) => l.purchase_order_item_id,
      (l) => l.qty,
    );
    for (const l of pr.items) {
      if (!l.purchase_order_item_id) continue;
      const po = poItems.get(l.purchase_order_item_id);
      const row = `Dòng ${l.idx}`;
      if (!po) {
        errors.push(`${row}: dòng PO không tồn tại`);
        continue;
      }
      if (po.parent.docstatus !== DocStatus.SUBMITTED)
        errors.push(`${row}: ${po.parent.name} chưa submit hoặc đã huỷ`);
      else if (po.parent.status === PurchaseOrderStatus.CLOSED)
        errors.push(`${row}: ${po.parent.name} đã đóng`);
      if (po.parent.supplier_id !== pr.supplier_id)
        errors.push(`${row}: ${po.parent.name} là của nhà cung cấp khác`);
      if (po.item_id !== l.item_id)
        errors.push(`${row}: item khác với dòng PO`);
      const remaining = po.qty.minus(po.received_qty);
      const total = want.get(po.id)!;
      if (total.gt(remaining)) {
        errors.push(
          `${row}: nhận ${total.toString()} vượt phần còn lại ${remaining.toString()} của ${po.parent.name}`,
        );
      }
    }
    if (errors.length) throw new BadRequestException(errors);

    await this.ledger.post(
      tx,
      await this.sleLines(tx, pr, (l) => ({
        actual_qty: l.qty,
        incoming_rate: l.rate,
      })),
    );
    for (const [poItemId, qty] of want) {
      await tx.purchaseOrderItem.update({
        where: { id: poItemId },
        data: { received_qty: { increment: qty } },
      });
    }
    await recomputePurchaseOrders(
      tx,
      [...poItems.values()].map((p) => p.parent_id),
    );
    await this.markSubmitted(tx, pr.id, StockDocStatus.TO_BILL);
  }

  private async cancelReceipt(tx: Tx, pr: PrWithItems): Promise<void> {
    const [invoices, returns] = await Promise.all([
      tx.purchaseInvoice.findMany({
        where: {
          docstatus: 1,
          items: { some: { purchase_receipt_item: { parent_id: pr.id } } },
        },
        select: { name: true },
      }),
      tx.purchaseReceipt.findMany({
        where: { docstatus: 1, return_against: pr.id },
        select: { name: true },
      }),
    ]);
    const blockers = [...invoices, ...returns].map((d) => d.name);
    if (blockers.length) {
      throw new ConflictException(
        `Không thể cancel: còn chứng từ đã submit lấy từ phiếu này (${blockers.join(', ')}) — cancel chúng trước`,
      );
    }
    const poItems = await this.lockPoLines(
      tx,
      pr.items.map((l) => l.purchase_order_item_id),
    );
    await this.ledger.cancel(tx, StockVoucherType.PURCHASE_RECEIPT, pr.id);
    for (const [poItemId, qty] of sumBy(
      pr.items,
      (l) => l.purchase_order_item_id,
      (l) => l.qty,
    )) {
      await tx.purchaseOrderItem.update({
        where: { id: poItemId },
        data: { received_qty: { decrement: qty } },
      });
    }
    await recomputePurchaseOrders(
      tx,
      [...poItems.values()].map((p) => p.parent_id),
    );
    await this.markCancelled(tx, pr.id);
  }

  // ───────────────────────────── phiếu trả ─────────────────────────────

  private async submitReturn(tx: Tx, ret: PrWithItems): Promise<void> {
    const origId = ret.return_against!;
    const origStatus = await lockDoc(
      tx,
      'purchase_receipt',
      origId,
      'phiếu nhập gốc',
    );
    const errors = await this.masterErrors(tx, ret);
    if (origStatus !== DocStatus.SUBMITTED)
      errors.push('Phiếu nhập gốc chưa submit hoặc đã huỷ');
    const poItems = await this.lockPoLines(
      tx,
      ret.items.map((l) => l.purchase_order_item_id),
    );

    const origLines = new Map(
      (
        await tx.purchaseReceiptItem.findMany({ where: { parent_id: origId } })
      ).map((l) => [l.id, l]),
    );
    const back = sumBy(
      ret.items,
      (l) => l.return_against_item_id,
      (l) => l.qty.abs(),
    );
    for (const l of ret.items) {
      const o = l.return_against_item_id
        ? origLines.get(l.return_against_item_id)
        : undefined;
      const row = `Dòng ${l.idx}`;
      if (!o) {
        errors.push(`${row}: dòng gốc không thuộc phiếu nhập gốc`);
        continue;
      }
      if (!l.qty.lt(0)) errors.push(`${row}: phiếu trả phải có qty âm`);
      const remaining = o.qty.minus(o.returned_qty);
      const total = back.get(o.id)!;
      if (total.gt(remaining)) {
        errors.push(
          `${row}: trả ${total.toString()} vượt số còn có thể trả ${remaining.toString()}`,
        );
      }
    }
    if (errors.length) throw new BadRequestException(errors);

    // Xuất kho theo đúng giá nhập gốc (skill stock-ledger mục 4).
    await this.ledger.post(
      tx,
      await this.sleLines(tx, ret, (l) => ({
        actual_qty: l.qty,
        outgoing_rate: origLines.get(l.return_against_item_id!)!.rate,
      })),
    );
    for (const [origItemId, qty] of back) {
      await tx.purchaseReceiptItem.update({
        where: { id: origItemId },
        data: { returned_qty: { increment: qty } },
      });
    }
    // Dòng PO: received_qty là số ròng → trừ; returned_qty cộng (Overview mục 9, quyết định 3).
    for (const [poItemId, qty] of sumBy(
      ret.items,
      (l) => l.purchase_order_item_id,
      (l) => l.qty.abs(),
    )) {
      await tx.purchaseOrderItem.update({
        where: { id: poItemId },
        data: {
          received_qty: { decrement: qty },
          returned_qty: { increment: qty },
        },
      });
    }
    await recomputePurchaseReceipts(tx, [origId]);
    await recomputePurchaseOrders(
      tx,
      [...poItems.values()].map((p) => p.parent_id),
    );
    await this.markSubmitted(tx, ret.id, StockDocStatus.RETURN);
  }

  private async cancelReturn(tx: Tx, ret: PrWithItems): Promise<void> {
    const origId = ret.return_against!;
    await lockDoc(tx, 'purchase_receipt', origId, 'phiếu nhập gốc');
    const poItems = await this.lockPoLines(
      tx,
      ret.items.map((l) => l.purchase_order_item_id),
    );

    // Huỷ phiếu trả = nhận lại hàng → không được vượt số đặt (nếu đã nhận bù sau khi trả).
    const back = sumBy(
      ret.items,
      (l) => l.purchase_order_item_id,
      (l) => l.qty.abs(),
    );
    const errors: string[] = [];
    for (const [poItemId, qty] of back) {
      const po = poItems.get(poItemId)!;
      if (po.received_qty.plus(qty).gt(po.qty)) {
        errors.push(
          `${po.parent.name}: đã nhận bù sau khi trả — huỷ phiếu trả sẽ vượt số đặt`,
        );
      }
    }
    if (errors.length) throw new ConflictException(errors);

    await this.ledger.cancel(tx, StockVoucherType.PURCHASE_RECEIPT, ret.id);
    for (const [origItemId, qty] of sumBy(
      ret.items,
      (l) => l.return_against_item_id,
      (l) => l.qty.abs(),
    )) {
      await tx.purchaseReceiptItem.update({
        where: { id: origItemId },
        data: { returned_qty: { decrement: qty } },
      });
    }
    for (const [poItemId, qty] of back) {
      await tx.purchaseOrderItem.update({
        where: { id: poItemId },
        data: {
          received_qty: { increment: qty },
          returned_qty: { decrement: qty },
        },
      });
    }
    await recomputePurchaseReceipts(tx, [origId]);
    await recomputePurchaseOrders(
      tx,
      [...poItems.values()].map((p) => p.parent_id),
    );
    await this.markCancelled(tx, ret.id);
  }

  // ───────────────────────────── helpers ─────────────────────────────

  /** Lock các PO chứa những dòng này (thứ tự id cố định) rồi đọc lại dòng PO mới nhất. */
  private async lockPoLines(tx: Tx, poItemIds: (string | null)[]) {
    const ids = [...new Set(poItemIds.filter((x): x is string => !!x))];
    if (ids.length === 0) return new Map<string, PoLine>();
    const parents = await tx.purchaseOrderItem.findMany({
      where: { id: { in: ids } },
      select: { parent_id: true },
    });
    await lockDocs(
      tx,
      'purchase_order',
      parents.map((p) => p.parent_id),
      'Purchase Order',
    );
    const rows = await tx.purchaseOrderItem.findMany({
      where: { id: { in: ids } },
      include: {
        parent: {
          select: {
            name: true,
            docstatus: true,
            status: true,
            supplier_id: true,
          },
        },
      },
    });
    return new Map(rows.map((r) => [r.id, r]));
  }

  private async masterErrors(tx: Tx, pr: PrWithItems): Promise<string[]> {
    const m = await loadMasters(
      tx,
      pr.items.map((l) => l.item_id),
      pr.items.map((l) => l.warehouse_id),
    );
    return [
      ...(await supplierErrors(tx, pr.supplier_id)),
      ...pr.items.flatMap((l) =>
        lineMasterErrors(`Dòng ${l.idx}`, m, l.item_id, l.warehouse_id),
      ),
    ];
  }

  /** Dòng ghi sổ kho — bỏ qua item không quản lý tồn (dịch vụ). */
  private async sleLines(
    tx: Tx,
    pr: PrWithItems,
    movement: (
      l: PrLine,
    ) => Pick<SleInput, 'actual_qty' | 'incoming_rate' | 'outgoing_rate'>,
  ): Promise<SleInput[]> {
    const stockItems = new Set(
      (
        await tx.item.findMany({
          where: {
            id: { in: pr.items.map((l) => l.item_id) },
            is_stock_item: true,
          },
          select: { id: true },
        })
      ).map((i) => i.id),
    );
    return pr.items
      .filter((l) => stockItems.has(l.item_id))
      .map((l) => ({
        item_id: l.item_id,
        warehouse_id: l.warehouse_id,
        voucher_type: StockVoucherType.PURCHASE_RECEIPT,
        voucher_id: pr.id,
        voucher_detail_id: l.id,
        ...movement(l),
      }));
  }

  private markSubmitted(tx: Tx, id: string, status: string) {
    return tx.purchaseReceipt.update({
      where: { id },
      data: {
        docstatus: DocStatus.SUBMITTED,
        status,
        posting_date: businessToday(),
        updated_by: RequestContext.userId,
      },
    });
  }

  private markCancelled(tx: Tx, id: string) {
    return tx.purchaseReceipt.update({
      where: { id },
      data: {
        docstatus: DocStatus.CANCELLED,
        status: StockDocStatus.CANCELLED,
        updated_by: RequestContext.userId,
      },
    });
  }

  private async prepare(tx: Tx, dto: PurchaseReceiptDto) {
    const m = await loadMasters(
      tx,
      dto.items.map((l) => l.item_id),
      dto.items.map((l) => l.warehouse_id),
    );
    const errors = await supplierErrors(tx, dto.supplier_id);
    const poLines = new Map(
      (
        await tx.purchaseOrderItem.findMany({
          where: {
            id: {
              in: dto.items
                .map((l) => l.purchase_order_item_id)
                .filter((x): x is string => !!x),
            },
          },
          include: {
            parent: { select: { supplier_id: true, docstatus: true } },
          },
        })
      ).map((l) => [l.id, l]),
    );
    const actor = RequestContext.userId;
    const lines = dto.items.map((l, i) => {
      const row = `Dòng ${i + 1}`;
      errors.push(...lineMasterErrors(row, m, l.item_id, l.warehouse_id));
      const qty = new D(l.qty);
      if (!qty.gt(0)) errors.push(`${row}: qty phải > 0`);
      const po = l.purchase_order_item_id
        ? poLines.get(l.purchase_order_item_id)
        : undefined;
      if (l.purchase_order_item_id) {
        if (!po) errors.push(`${row}: dòng PO không tồn tại`);
        else {
          if (po.item_id !== l.item_id)
            errors.push(`${row}: item khác với dòng PO`);
          if (po.parent.supplier_id !== dto.supplier_id)
            errors.push(`${row}: dòng PO của nhà cung cấp khác`);
          if (po.parent.docstatus !== DocStatus.SUBMITTED)
            errors.push(`${row}: PO chưa submit hoặc đã huỷ`);
        }
      }
      const rate: Decimal =
        l.rate !== undefined
          ? new D(l.rate)
          : (po?.rate ??
            m.items.get(l.item_id)?.standard_buying_rate ??
            new D(0));
      return {
        idx: i + 1,
        item_id: l.item_id,
        warehouse_id: l.warehouse_id,
        qty,
        rate,
        amount: lineAmount(qty, rate),
        purchase_order_item_id: l.purchase_order_item_id ?? null,
        created_by: actor,
        updated_by: actor,
      };
    });
    if (errors.length) throw new BadRequestException(errors);
    return {
      header: {
        supplier_id: dto.supplier_id,
        posting_date: businessToday(),
        grand_total: grandTotal(lines),
        updated_by: actor,
      },
      lines,
    };
  }
}

type PrWithItems = Prisma.PurchaseReceiptGetPayload<{
  include: { items: true };
}>;
type PrLine = PrWithItems['items'][number];
type PoLine = Prisma.PurchaseOrderItemGetPayload<{
  include: {
    parent: {
      select: { name: true; docstatus: true; status: true; supplier_id: true };
    };
  };
}>;

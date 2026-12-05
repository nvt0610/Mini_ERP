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
  SalesOrderStatus,
  StockDocStatus,
  StockVoucherType,
} from '../../../common/erp-enums';
import { businessToday } from '../../../common/time';
import { JobsService } from '../../../common/jobs/jobs.service';
import { STOCK_CHECK_LOW } from '../../notification/stock-alert.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { SleInput, StockLedgerService } from '../../stock/stock-ledger.service';
import {
  DeliveryNoteListQueryDto,
  MakeSalesReturnDto,
  DeliveryNoteDto,
} from '../selling.dto';
import {
  dnInclude,
  DeliveryNoteRow,
  recomputeSalesOrders,
  recomputeDeliveryNotes,
  customerErrors,
} from '../selling.shared';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const LABEL = 'Delivery Note';

/**
 * Delivery Note — xuất kho giao khách (+ phiếu khách trả hàng `is_return`).
 * Luồng SO → DN → SINV, link theo dòng (skill erp-document-lifecycle mục 4).
 */
@Injectable()
export class DeliveryNoteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedgerService,
    private readonly jobs: JobsService,
  ) {}

  async list(q: DeliveryNoteListQueryDto): Promise<Paginated<DeliveryNoteRow>> {
    const where: Prisma.DeliveryNoteWhereInput = {
      ...docWhere(q),
      ...(q.customer_id ? { customer_id: q.customer_id } : {}),
      ...(q.sales_order_id
        ? {
            items: {
              some: { sales_order_item: { parent_id: q.sales_order_id } },
            },
          }
        : {}),
      ...(q.is_return !== undefined ? { is_return: q.is_return } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.deliveryNote.findMany({
        where,
        include: dnInclude,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.deliveryNote.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }

  async get(id: string): Promise<DeliveryNoteRow> {
    const row = await this.prisma.deliveryNote.findUnique({
      where: { id },
      include: dnInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    return row;
  }

  async create(dto: DeliveryNoteDto): Promise<DeliveryNoteRow> {
    const id = await this.prisma.$transaction(async (tx) => {
      const data = await this.prepare(tx, dto);
      const dn = await tx.deliveryNote.create({
        data: {
          ...data.header,
          name: await nextDocName(tx, 'DN-'),
          created_by: RequestContext.userId,
          items: { create: data.lines },
        },
      });
      return dn.id;
    });
    return this.get(id);
  }

  /** Tạo DN Draft từ SO: mỗi dòng = phần chưa giao (qty − delivered_qty). */
  async createFromSalesOrder(soId: string): Promise<DeliveryNoteRow> {
    const so = await this.prisma.salesOrder.findUnique({
      where: { id: soId },
      include: { items: { orderBy: { idx: 'asc' } } },
    });
    if (!so) throw new NotFoundException('Không tìm thấy Sales Order');
    if (
      so.docstatus !== DocStatus.SUBMITTED ||
      so.status === SalesOrderStatus.CLOSED
    ) {
      throw new ConflictException(
        'Chỉ tạo phiếu giao từ SO đã submit và chưa đóng',
      );
    }
    const items = so.items
      .map((l) => ({ l, remaining: l.qty.minus(l.delivered_qty) }))
      .filter((x) => x.remaining.gt(0))
      .map(({ l, remaining }) => ({
        item_id: l.item_id,
        warehouse_id: l.warehouse_id,
        qty: remaining.toString(),
        rate: l.rate.toString(),
        sales_order_item_id: l.id,
      }));
    if (items.length === 0) throw new ConflictException('SO đã giao đủ hàng');
    return this.create({ customer_id: so.customer_id, items });
  }

  /** Sửa Draft thường (phiếu trả: xoá rồi tạo lại). */
  async update(id: string, dto: DeliveryNoteDto): Promise<DeliveryNoteRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'delivery_note', id, LABEL),
        DocStatus.DRAFT,
        'sửa',
      );
      const dn = await tx.deliveryNote.findUniqueOrThrow({ where: { id } });
      if (dn.is_return) {
        throw new ConflictException(
          'Phiếu trả hàng không sửa được — xoá rồi tạo lại',
        );
      }
      const data = await this.prepare(tx, dto);
      await tx.deliveryNoteItem.deleteMany({ where: { parent_id: id } });
      await tx.deliveryNote.update({
        where: { id },
        data: { ...data.header, items: { create: data.lines } },
      });
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'delivery_note', id, LABEL),
        DocStatus.DRAFT,
        'xoá',
      );
      await tx.deliveryNote.delete({ where: { id } });
    });
  }

  /**
   * Tạo phiếu trả hàng (Draft) từ DN đã submit. qty lưu số âm, rate & kho theo dòng gốc.
   * Bỏ trống items = trả toàn bộ phần còn lại.
   */
  async makeReturn(
    id: string,
    dto: MakeSalesReturnDto,
  ): Promise<DeliveryNoteRow> {
    const newId = await this.prisma.$transaction(async (tx) => {
      const orig = await tx.deliveryNote.findUnique({
        where: { id },
        include: { items: { orderBy: { idx: 'asc' } } },
      });
      if (!orig) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
      if (orig.docstatus !== DocStatus.SUBMITTED || orig.is_return) {
        throw new ConflictException(
          'Chỉ tạo phiếu trả từ phiếu giao (không phải phiếu trả) đã submit',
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
            sales_order_item_id: w.line.sales_order_item_id,
            return_against_item_id: w.line.id,
            created_by: actor,
            updated_by: actor,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (errors.length) throw new BadRequestException(errors);
      if (lines.length === 0)
        throw new ConflictException('Phiếu giao đã trả hết');

      const ret = await tx.deliveryNote.create({
        data: {
          name: await nextDocName(tx, 'DN-'),
          customer_id: orig.customer_id,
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

  async submit(id: string): Promise<DeliveryNoteRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'delivery_note', id, LABEL),
        DocStatus.DRAFT,
        'submit',
      );
      const dn = await tx.deliveryNote.findUniqueOrThrow({
        where: { id },
        include: { items: { orderBy: { idx: 'asc' } } },
      });
      if (dn.is_return) await this.submitReturn(tx, dn);
      else await this.submitDelivery(tx, dn);
    });
    await this.jobs.enqueue(STOCK_CHECK_LOW, { voucher_id: id }); // sau commit
    return this.get(id);
  }

  async cancel(id: string): Promise<DeliveryNoteRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'delivery_note', id, LABEL),
        DocStatus.SUBMITTED,
        'cancel',
      );
      const dn = await tx.deliveryNote.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
      if (dn.is_return) await this.cancelReturn(tx, dn);
      else await this.cancelDelivery(tx, dn);
    });
    await this.jobs.enqueue(STOCK_CHECK_LOW, { voucher_id: id }); // sau commit
    return this.get(id);
  }

  // ───────────────────────── phiếu giao thường ─────────────────────────

  private async submitDelivery(tx: Tx, dn: DnWithItems): Promise<void> {
    const errors = await this.masterErrors(tx, dn);
    const soItems = await this.lockSoLines(
      tx,
      dn.items.map((l) => l.sales_order_item_id),
    );

    // Không giao vượt phần còn lại của dòng SO (gộp nhiều dòng DN cùng trỏ 1 dòng SO).
    const want = sumBy(
      dn.items,
      (l) => l.sales_order_item_id,
      (l) => l.qty,
    );
    for (const l of dn.items) {
      if (!l.sales_order_item_id) continue;
      const so = soItems.get(l.sales_order_item_id);
      const row = `Dòng ${l.idx}`;
      if (!so) {
        errors.push(`${row}: dòng SO không tồn tại`);
        continue;
      }
      if (so.parent.docstatus !== DocStatus.SUBMITTED)
        errors.push(`${row}: ${so.parent.name} chưa submit hoặc đã huỷ`);
      else if (so.parent.status === SalesOrderStatus.CLOSED)
        errors.push(`${row}: ${so.parent.name} đã đóng`);
      if (so.parent.customer_id !== dn.customer_id)
        errors.push(`${row}: ${so.parent.name} là của khách hàng khác`);
      if (so.item_id !== l.item_id)
        errors.push(`${row}: item khác với dòng SO`);
      const remaining = so.qty.minus(so.delivered_qty);
      const total = want.get(so.id)!;
      if (total.gt(remaining)) {
        errors.push(
          `${row}: giao ${total.toString()} vượt phần còn lại ${remaining.toString()} của ${so.parent.name}`,
        );
      }
    }
    if (errors.length) throw new BadRequestException(errors);

    // Xuất kho theo giá vốn bình quân hiện tại (không theo giá bán).
    await this.ledger.post(
      tx,
      await this.sleLines(tx, dn, (l) => ({ actual_qty: l.qty.negated() })),
    );
    for (const [soItemId, qty] of want) {
      await tx.salesOrderItem.update({
        where: { id: soItemId },
        data: { delivered_qty: { increment: qty } },
      });
    }
    await recomputeSalesOrders(
      tx,
      [...soItems.values()].map((p) => p.parent_id),
    );
    await this.markSubmitted(tx, dn.id, StockDocStatus.TO_BILL);
  }

  private async cancelDelivery(tx: Tx, dn: DnWithItems): Promise<void> {
    const [invoices, returns] = await Promise.all([
      tx.salesInvoice.findMany({
        where: {
          docstatus: 1,
          items: { some: { delivery_note_item: { parent_id: dn.id } } },
        },
        select: { name: true },
      }),
      tx.deliveryNote.findMany({
        where: { docstatus: 1, return_against: dn.id },
        select: { name: true },
      }),
    ]);
    const blockers = [...invoices, ...returns].map((d) => d.name);
    if (blockers.length) {
      throw new ConflictException(
        `Không thể cancel: còn chứng từ đã submit lấy từ phiếu này (${blockers.join(', ')}) — cancel chúng trước`,
      );
    }
    const soItems = await this.lockSoLines(
      tx,
      dn.items.map((l) => l.sales_order_item_id),
    );
    await this.ledger.cancel(tx, StockVoucherType.DELIVERY_NOTE, dn.id);
    for (const [soItemId, qty] of sumBy(
      dn.items,
      (l) => l.sales_order_item_id,
      (l) => l.qty,
    )) {
      await tx.salesOrderItem.update({
        where: { id: soItemId },
        data: { delivered_qty: { decrement: qty } },
      });
    }
    await recomputeSalesOrders(
      tx,
      [...soItems.values()].map((p) => p.parent_id),
    );
    await this.markCancelled(tx, dn.id);
  }

  // ───────────────────────────── phiếu trả ─────────────────────────────

  private async submitReturn(tx: Tx, ret: DnWithItems): Promise<void> {
    const origId = ret.return_against!;
    const origStatus = await lockDoc(
      tx,
      'delivery_note',
      origId,
      'phiếu giao gốc',
    );
    const errors = await this.masterErrors(tx, ret);
    if (origStatus !== DocStatus.SUBMITTED)
      errors.push('Phiếu giao gốc chưa submit hoặc đã huỷ');
    const soItems = await this.lockSoLines(
      tx,
      ret.items.map((l) => l.sales_order_item_id),
    );

    const origLines = new Map(
      (
        await tx.deliveryNoteItem.findMany({ where: { parent_id: origId } })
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
        errors.push(`${row}: dòng gốc không thuộc phiếu giao gốc`);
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

    // Nhập lại kho theo GIÁ VỐN LÚC XUẤT của dòng DN gốc, không theo giá bán (skill stock-ledger mục 4).
    const cost = await this.deliveredCost(tx, [...back.keys()]);
    await this.ledger.post(
      tx,
      await this.sleLines(tx, ret, (l) => ({
        actual_qty: l.qty.negated(),
        incoming_rate: cost.get(l.return_against_item_id!) ?? new D(0),
      })),
    );
    for (const [origItemId, qty] of back) {
      await tx.deliveryNoteItem.update({
        where: { id: origItemId },
        data: { returned_qty: { increment: qty } },
      });
    }
    // Dòng SO: delivered_qty là số ròng → trừ; returned_qty cộng (Overview mục 9, quyết định 3).
    for (const [soItemId, qty] of sumBy(
      ret.items,
      (l) => l.sales_order_item_id,
      (l) => l.qty.abs(),
    )) {
      await tx.salesOrderItem.update({
        where: { id: soItemId },
        data: {
          delivered_qty: { decrement: qty },
          returned_qty: { increment: qty },
        },
      });
    }
    await recomputeDeliveryNotes(tx, [origId]);
    await recomputeSalesOrders(
      tx,
      [...soItems.values()].map((p) => p.parent_id),
    );
    await this.markSubmitted(tx, ret.id, StockDocStatus.RETURN);
  }

  private async cancelReturn(tx: Tx, ret: DnWithItems): Promise<void> {
    const origId = ret.return_against!;
    await lockDoc(tx, 'delivery_note', origId, 'phiếu giao gốc');
    const soItems = await this.lockSoLines(
      tx,
      ret.items.map((l) => l.sales_order_item_id),
    );

    // Huỷ phiếu trả = coi như giao lại → không được vượt số đặt (nếu đã giao bù sau khi trả).
    const back = sumBy(
      ret.items,
      (l) => l.sales_order_item_id,
      (l) => l.qty.abs(),
    );
    const errors: string[] = [];
    for (const [soItemId, qty] of back) {
      const so = soItems.get(soItemId)!;
      if (so.delivered_qty.plus(qty).gt(so.qty)) {
        errors.push(
          `${so.parent.name}: đã giao bù sau khi trả — huỷ phiếu trả sẽ vượt số đặt`,
        );
      }
    }
    if (errors.length) throw new ConflictException(errors);

    await this.ledger.cancel(tx, StockVoucherType.DELIVERY_NOTE, ret.id);
    for (const [origItemId, qty] of sumBy(
      ret.items,
      (l) => l.return_against_item_id,
      (l) => l.qty.abs(),
    )) {
      await tx.deliveryNoteItem.update({
        where: { id: origItemId },
        data: { returned_qty: { decrement: qty } },
      });
    }
    for (const [soItemId, qty] of back) {
      await tx.salesOrderItem.update({
        where: { id: soItemId },
        data: {
          delivered_qty: { increment: qty },
          returned_qty: { decrement: qty },
        },
      });
    }
    await recomputeDeliveryNotes(tx, [origId]);
    await recomputeSalesOrders(
      tx,
      [...soItems.values()].map((p) => p.parent_id),
    );
    await this.markCancelled(tx, ret.id);
  }

  // ───────────────────────────── helpers ─────────────────────────────

  /** Lock các SO chứa những dòng này (thứ tự id cố định) rồi đọc lại dòng SO mới nhất. */
  private async lockSoLines(tx: Tx, soItemIds: (string | null)[]) {
    const ids = [...new Set(soItemIds.filter((x): x is string => !!x))];
    if (ids.length === 0) return new Map<string, SoLine>();
    const parents = await tx.salesOrderItem.findMany({
      where: { id: { in: ids } },
      select: { parent_id: true },
    });
    await lockDocs(
      tx,
      'sales_order',
      parents.map((p) => p.parent_id),
      'Sales Order',
    );
    const rows = await tx.salesOrderItem.findMany({
      where: { id: { in: ids } },
      include: {
        parent: {
          select: {
            name: true,
            docstatus: true,
            status: true,
            customer_id: true,
          },
        },
      },
    });
    return new Map(rows.map((r) => [r.id, r]));
  }

  private async masterErrors(tx: Tx, dn: DnWithItems): Promise<string[]> {
    const m = await loadMasters(
      tx,
      dn.items.map((l) => l.item_id),
      dn.items.map((l) => l.warehouse_id),
    );
    return [
      ...(await customerErrors(tx, dn.customer_id)),
      ...dn.items.flatMap((l) =>
        lineMasterErrors(`Dòng ${l.idx}`, m, l.item_id, l.warehouse_id),
      ),
    ];
  }

  /** Giá vốn đã xuất của từng dòng DN gốc = valuation_rate trên SLE xuất còn hiệu lực. */
  private async deliveredCost(
    tx: Tx,
    dnItemIds: string[],
  ): Promise<Map<string, Decimal>> {
    const rows = await tx.stockLedgerEntry.findMany({
      where: {
        voucher_type: StockVoucherType.DELIVERY_NOTE,
        voucher_detail_id: { in: dnItemIds },
        is_cancelled: false,
        actual_qty: { lt: 0 },
      },
      select: { voucher_detail_id: true, valuation_rate: true },
    });
    return new Map(rows.map((r) => [r.voucher_detail_id, r.valuation_rate]));
  }

  /** Dòng ghi sổ kho — bỏ qua item không quản lý tồn (dịch vụ). */
  private async sleLines(
    tx: Tx,
    dn: DnWithItems,
    movement: (
      l: DnLine,
    ) => Pick<SleInput, 'actual_qty' | 'incoming_rate' | 'outgoing_rate'>,
  ): Promise<SleInput[]> {
    const stockItems = new Set(
      (
        await tx.item.findMany({
          where: {
            id: { in: dn.items.map((l) => l.item_id) },
            is_stock_item: true,
          },
          select: { id: true },
        })
      ).map((i) => i.id),
    );
    return dn.items
      .filter((l) => stockItems.has(l.item_id))
      .map((l) => ({
        item_id: l.item_id,
        warehouse_id: l.warehouse_id,
        voucher_type: StockVoucherType.DELIVERY_NOTE,
        voucher_id: dn.id,
        voucher_detail_id: l.id,
        ...movement(l),
      }));
  }

  private markSubmitted(tx: Tx, id: string, status: string) {
    return tx.deliveryNote.update({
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
    return tx.deliveryNote.update({
      where: { id },
      data: {
        docstatus: DocStatus.CANCELLED,
        status: StockDocStatus.CANCELLED,
        updated_by: RequestContext.userId,
      },
    });
  }

  private async prepare(tx: Tx, dto: DeliveryNoteDto) {
    const m = await loadMasters(
      tx,
      dto.items.map((l) => l.item_id),
      dto.items.map((l) => l.warehouse_id),
    );
    const errors = await customerErrors(tx, dto.customer_id);
    const soLines = new Map(
      (
        await tx.salesOrderItem.findMany({
          where: {
            id: {
              in: dto.items
                .map((l) => l.sales_order_item_id)
                .filter((x): x is string => !!x),
            },
          },
          include: {
            parent: { select: { customer_id: true, docstatus: true } },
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
      const so = l.sales_order_item_id
        ? soLines.get(l.sales_order_item_id)
        : undefined;
      if (l.sales_order_item_id) {
        if (!so) errors.push(`${row}: dòng SO không tồn tại`);
        else {
          if (so.item_id !== l.item_id)
            errors.push(`${row}: item khác với dòng SO`);
          if (so.parent.customer_id !== dto.customer_id)
            errors.push(`${row}: dòng SO của khách hàng khác`);
          if (so.parent.docstatus !== DocStatus.SUBMITTED)
            errors.push(`${row}: SO chưa submit hoặc đã huỷ`);
        }
      }
      const rate: Decimal =
        l.rate !== undefined
          ? new D(l.rate)
          : (so?.rate ??
            m.items.get(l.item_id)?.standard_selling_rate ??
            new D(0));
      return {
        idx: i + 1,
        item_id: l.item_id,
        warehouse_id: l.warehouse_id,
        qty,
        rate,
        amount: lineAmount(qty, rate),
        sales_order_item_id: l.sales_order_item_id ?? null,
        created_by: actor,
        updated_by: actor,
      };
    });
    if (errors.length) throw new BadRequestException(errors);
    return {
      header: {
        customer_id: dto.customer_id,
        posting_date: businessToday(),
        grand_total: grandTotal(lines),
        updated_by: actor,
      },
      lines,
    };
  }
}

type DnWithItems = Prisma.DeliveryNoteGetPayload<{
  include: { items: true };
}>;
type DnLine = DnWithItems['items'][number];
type SoLine = Prisma.SalesOrderItemGetPayload<{
  include: {
    parent: {
      select: { name: true; docstatus: true; status: true; customer_id: true };
    };
  };
}>;

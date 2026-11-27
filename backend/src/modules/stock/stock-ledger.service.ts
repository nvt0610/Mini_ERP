import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RequestContext } from '../../common/context/request-context';
import { StockVoucherType } from '../../common/erp-enums';
import {
  applyIncoming,
  applyOutgoing,
  BinState,
  Decimal,
  Movement,
  NegativeStockError,
  reverseEntry,
  ZERO,
} from './valuation';

type Tx = Prisma.TransactionClient;

export interface SleInput {
  item_id: string;
  warehouse_id: string;
  /** + nhập, − xuất */
  actual_qty: Decimal;
  /** Bắt buộc khi nhập (trừ khi dùng rate_from_entry) */
  incoming_rate?: Decimal;
  /** Xuất theo giá chỉ định (trả hàng mua); bỏ trống = giá bình quân */
  outgoing_rate?: Decimal;
  /** Nhập theo đúng giá của entry thứ n đã xuất trước đó (chuyển kho) */
  rate_from_entry?: number;
  voucher_type: StockVoucherType;
  voucher_id: string;
  voucher_detail_id: string;
}

export interface SleResult {
  /** Giá của lần nhập/xuất này — DN dùng làm giá vốn, Transfer dùng cho kho đích */
  rate: Decimal;
}

interface LockedBin {
  id: string;
  item_id: string;
  warehouse_id: string;
  state: BinState;
  changed: boolean;
}

const keyOf = (item: string, wh: string) => `${item}|${wh}`;

/**
 * Sổ kho (skill stock-ledger). Chỉ PR, DN, Stock Entry gọi vào đây, luôn trong
 * transaction của chứng từ (nhận `tx`, không tự mở transaction).
 */
@Injectable()
export class StockLedgerService {
  /** Ghi SLE + cập nhật Bin. Lỗi tồn âm → BadRequest, caller rollback cả chứng từ. */
  async post(
    tx: Tx,
    entries: SleInput[],
    postedAt = new Date(),
  ): Promise<SleResult[]> {
    const bins = await this.lockBins(tx, entries);
    const results: SleResult[] = [];
    const rows: Prisma.StockLedgerEntryCreateManyInput[] = [];
    const actor = RequestContext.userId;

    for (const e of entries) {
      const bin = bins.get(keyOf(e.item_id, e.warehouse_id))!;
      let m: Movement;
      if (e.actual_qty.gt(0)) {
        const inRate =
          e.rate_from_entry !== undefined
            ? results[e.rate_from_entry].rate
            : e.incoming_rate;
        if (!inRate) throw new Error('Thiếu incoming_rate cho dòng nhập kho');
        m = applyIncoming(bin.state, e.actual_qty, inRate);
      } else {
        m = await this.outgoing(tx, bin, e.actual_qty.abs(), e.outgoing_rate);
      }

      rows.push({
        item_id: e.item_id,
        warehouse_id: e.warehouse_id,
        posting_datetime: postedAt,
        actual_qty: e.actual_qty,
        qty_after_transaction: m.next.qty,
        incoming_rate: e.actual_qty.gt(0) ? m.rate : ZERO,
        valuation_rate: m.next.rate,
        stock_value_difference: m.valueDiff,
        voucher_type: e.voucher_type,
        voucher_id: e.voucher_id,
        voucher_detail_id: e.voucher_detail_id,
        created_by: actor,
        updated_by: actor,
      });
      bin.state = m.next;
      bin.changed = true;
      results.push({ rate: m.rate });
    }

    await tx.stockLedgerEntry.createMany({ data: rows });
    await this.saveBins(tx, bins);
    return results;
  }

  /**
   * Huỷ toàn bộ SLE của một chứng từ: đánh dấu bản gốc is_cancelled TRƯỚC (vì partial
   * unique index), rồi ghi bản đảo ngược (cũng is_cancelled = true) và cập nhật Bin.
   */
  async cancel(
    tx: Tx,
    voucherType: StockVoucherType,
    voucherId: string,
  ): Promise<void> {
    const originals = await tx.stockLedgerEntry.findMany({
      where: {
        voucher_type: voucherType,
        voucher_id: voucherId,
        is_cancelled: false,
      },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    if (originals.length === 0) return;

    const bins = await this.lockBins(tx, originals);
    await tx.stockLedgerEntry.updateMany({
      where: { id: { in: originals.map((o) => o.id) } },
      data: { is_cancelled: true, updated_by: RequestContext.userId },
    });

    const now = new Date();
    const actor = RequestContext.userId;
    const reversals: Prisma.StockLedgerEntryCreateManyInput[] = [];
    for (const o of [...originals].reverse()) {
      const bin = bins.get(keyOf(o.item_id, o.warehouse_id))!;
      let m: Movement;
      try {
        m = reverseEntry(bin.state, o.actual_qty, o.stock_value_difference);
      } catch (e) {
        if (!(e instanceof NegativeStockError)) throw e;
        const { item, warehouse } = await this.names(tx, bin);
        throw new BadRequestException(
          `Không huỷ được: ${item} tại ${warehouse} sẽ bị âm kho ` +
            `(đang có ${e.available.toString()}, cần trả lại ${e.required.toString()})`,
        );
      }
      reversals.push({
        item_id: o.item_id,
        warehouse_id: o.warehouse_id,
        posting_datetime: now,
        actual_qty: o.actual_qty.negated(),
        qty_after_transaction: m.next.qty,
        incoming_rate: ZERO,
        valuation_rate: m.next.rate,
        stock_value_difference: o.stock_value_difference.negated(),
        voucher_type: o.voucher_type,
        voucher_id: o.voucher_id,
        voucher_detail_id: o.voucher_detail_id,
        is_cancelled: true,
        created_by: actor,
        updated_by: actor,
      });
      bin.state = m.next;
      bin.changed = true;
    }

    await tx.stockLedgerEntry.createMany({ data: reversals });
    await this.saveBins(tx, bins);
  }

  private async outgoing(
    tx: Tx,
    bin: LockedBin,
    q: Decimal,
    outRate?: Decimal,
  ): Promise<Movement> {
    try {
      return applyOutgoing(bin.state, q, outRate);
    } catch (e) {
      if (!(e instanceof NegativeStockError)) throw e;
      const { item, warehouse } = await this.names(tx, bin);
      throw new BadRequestException(
        `Không đủ tồn: ${item} tại ${warehouse} còn ${e.available.toString()}, cần xuất ${e.required.toString()}`,
      );
    }
  }

  /**
   * Tạo Bin nếu chưa có rồi lock tất cả theo thứ tự cố định (item_id, warehouse_id)
   * để 2 chứng từ chạm cùng nhiều Bin không deadlock.
   */
  private async lockBins(
    tx: Tx,
    entries: { item_id: string; warehouse_id: string }[],
  ): Promise<Map<string, LockedBin>> {
    const pairs = [
      ...new Map(
        entries.map((e) => [keyOf(e.item_id, e.warehouse_id), e]),
      ).values(),
    ].sort((a, b) =>
      // So sánh chuỗi thuần (không theo locale) = đúng thứ tự uuid của Postgres.
      keyOf(a.item_id, a.warehouse_id) < keyOf(b.item_id, b.warehouse_id)
        ? -1
        : 1,
    );
    const actor = RequestContext.userId;

    for (const p of pairs) {
      // @updatedAt không có default ở DB → SQL raw phải tự set updated_at.
      await tx.$executeRaw`
        INSERT INTO bin (id, item_id, warehouse_id, actual_qty, valuation_rate, stock_value,
                         created_at, updated_at, created_by)
        VALUES (gen_random_uuid(), ${p.item_id}::uuid, ${p.warehouse_id}::uuid, 0, 0, 0,
                now(), now(), ${actor}::uuid)
        ON CONFLICT (item_id, warehouse_id) DO NOTHING`;
    }

    const tuples = Prisma.join(
      pairs.map(
        (p) => Prisma.sql`(${p.item_id}::uuid, ${p.warehouse_id}::uuid)`,
      ),
    );
    const rows = await tx.$queryRaw<
      {
        id: string;
        item_id: string;
        warehouse_id: string;
        actual_qty: Decimal;
        valuation_rate: Decimal;
        stock_value: Decimal;
      }[]
    >`
      SELECT id, item_id, warehouse_id, actual_qty, valuation_rate, stock_value
      FROM bin WHERE (item_id, warehouse_id) IN (${tuples})
      ORDER BY item_id, warehouse_id
      FOR UPDATE`;

    return new Map(
      rows.map((r) => [
        keyOf(r.item_id, r.warehouse_id),
        {
          id: r.id,
          item_id: r.item_id,
          warehouse_id: r.warehouse_id,
          state: {
            qty: new Prisma.Decimal(r.actual_qty),
            rate: new Prisma.Decimal(r.valuation_rate),
            value: new Prisma.Decimal(r.stock_value),
          },
          changed: false,
        },
      ]),
    );
  }

  private async saveBins(tx: Tx, bins: Map<string, LockedBin>): Promise<void> {
    const actor = RequestContext.userId;
    for (const bin of bins.values()) {
      if (!bin.changed) continue;
      await tx.bin.update({
        where: { id: bin.id },
        data: {
          actual_qty: bin.state.qty,
          valuation_rate: bin.state.rate,
          stock_value: bin.state.value,
          updated_by: actor,
        },
      });
    }
  }

  private async names(tx: Tx, bin: LockedBin) {
    const [item, warehouse] = await Promise.all([
      tx.item.findUnique({
        where: { id: bin.item_id },
        select: { item_code: true },
      }),
      tx.warehouse.findUnique({
        where: { id: bin.warehouse_id },
        select: { name: true },
      }),
    ]);
    return {
      item: item?.item_code ?? bin.item_id,
      warehouse: warehouse?.name ?? bin.warehouse_id,
    };
  }
}

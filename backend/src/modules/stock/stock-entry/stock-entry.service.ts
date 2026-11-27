import {
  BadRequestException,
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
import { StockEntryType, StockVoucherType } from '../../../common/erp-enums';
import { contains, pageArgs } from '../../../common/dto/list-query.dto';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import { businessToday } from '../../../common/time';
import { JobsService } from '../../../common/jobs/jobs.service';
import { STOCK_CHECK_LOW } from '../../notification/stock-alert.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { SleInput, StockLedgerService } from '../stock-ledger.service';
import {
  StockEntryDto,
  StockEntryItemDto,
  StockEntryListQueryDto,
} from './stock-entry.dto';
import { checkWarehouses } from './stock-entry.rules';

type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;
const LABEL = 'Stock Entry';

const entryInclude = {
  items: {
    orderBy: { idx: 'asc' },
    include: {
      item: { select: { item_code: true, item_name: true } },
      s_warehouse: { select: { name: true } },
      t_warehouse: { select: { name: true } },
    },
  },
} satisfies Prisma.StockEntryInclude;

export type StockEntryRow = Prisma.StockEntryGetPayload<{
  include: typeof entryInclude;
}>;

/**
 * Stock Entry: nhập / xuất / chuyển kho ngoài mua bán (Overview 5.4).
 * Vòng đời theo skill erp-document-lifecycle; ghi sổ qua StockLedgerService.
 */
@Injectable()
export class StockEntryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedgerService,
    private readonly jobs: JobsService,
  ) {}

  async list(q: StockEntryListQueryDto): Promise<Paginated<StockEntryRow>> {
    const where: Prisma.StockEntryWhereInput = {
      ...(q.q ? { name: contains(q.q) } : {}),
      ...(q.docstatus !== undefined ? { docstatus: q.docstatus } : {}),
      ...(q.stock_entry_type ? { stock_entry_type: q.stock_entry_type } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.stockEntry.findMany({
        where,
        include: entryInclude,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.stockEntry.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }

  async get(id: string): Promise<StockEntryRow> {
    const row = await this.prisma.stockEntry.findUnique({
      where: { id },
      include: entryInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    return row;
  }

  /** Tạo Draft: cấp số STE-xxxx ngay (Overview mục 9, quyết định 1). */
  async create(dto: StockEntryDto): Promise<StockEntryRow> {
    const actor = RequestContext.userId;
    const id = await this.prisma.$transaction(async (tx) => {
      const lines = await this.prepareLines(
        tx,
        dto.stock_entry_type,
        dto.items,
      );
      const entry = await tx.stockEntry.create({
        data: {
          name: await nextDocName(tx, 'STE-'),
          stock_entry_type: dto.stock_entry_type,
          posting_date: businessToday(),
          created_by: actor,
          updated_by: actor,
          items: { create: lines },
        },
      });
      return entry.id;
    });
    return this.get(id);
  }

  /** Sửa Draft: thay toàn bộ header + dòng. */
  async update(id: string, dto: StockEntryDto): Promise<StockEntryRow> {
    const actor = RequestContext.userId;
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'stock_entry', id, LABEL),
        DocStatus.DRAFT,
        'sửa',
      );
      const lines = await this.prepareLines(
        tx,
        dto.stock_entry_type,
        dto.items,
      );
      await tx.stockEntryItem.deleteMany({ where: { parent_id: id } });
      await tx.stockEntry.update({
        where: { id },
        data: {
          stock_entry_type: dto.stock_entry_type,
          posting_date: businessToday(),
          updated_by: actor,
          items: { create: lines },
        },
      });
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'stock_entry', id, LABEL),
        DocStatus.DRAFT,
        'xoá',
      );
      await tx.stockEntry.delete({ where: { id } });
    });
  }

  /** Submit: kiểm tra lại, ghi sổ kho, khoá chứng từ — tất cả trong 1 transaction. */
  async submit(id: string): Promise<StockEntryRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'stock_entry', id, LABEL),
        DocStatus.DRAFT,
        'submit',
      );
      const entry = await tx.stockEntry.findUniqueOrThrow({
        where: { id },
        include: { items: { orderBy: { idx: 'asc' } } },
      });
      // Master có thể đã đổi từ lúc lưu Draft (disable, đổi is_stock_item) → kiểm tra lại.
      await this.prepareLines(
        tx,
        // DB có CHECK giới hạn giá trị nên ép kiểu an toàn.
        entry.stock_entry_type as StockEntryType,
        entry.items.map((l) => ({
          item_id: l.item_id,
          s_warehouse_id: l.s_warehouse_id ?? undefined,
          t_warehouse_id: l.t_warehouse_id ?? undefined,
          qty: l.qty.toString(),
          basic_rate: l.basic_rate.toString(),
        })),
      );

      const sle: SleInput[] = [];
      const outIndex = new Map<string, number>(); // dòng → vị trí entry xuất
      for (const l of entry.items) {
        const base = {
          item_id: l.item_id,
          voucher_type: StockVoucherType.STOCK_ENTRY,
          voucher_id: id,
          voucher_detail_id: l.id,
        };
        if (l.s_warehouse_id) {
          outIndex.set(l.id, sle.length);
          sle.push({
            ...base,
            warehouse_id: l.s_warehouse_id,
            actual_qty: l.qty.negated(),
          });
        }
        if (l.t_warehouse_id) {
          sle.push({
            ...base,
            warehouse_id: l.t_warehouse_id,
            actual_qty: l.qty,
            ...(l.s_warehouse_id
              ? { rate_from_entry: outIndex.get(l.id) } // chuyển kho: nhập đúng giá vừa xuất
              : { incoming_rate: l.basic_rate }),
          });
        }
      }
      const results = await this.ledger.post(tx, sle);

      // Dòng xuất/chuyển: ghi lại giá vốn thực tế đã dùng (giống ERPNext).
      for (const l of entry.items) {
        const i = outIndex.get(l.id);
        if (i === undefined) continue;
        await tx.stockEntryItem.update({
          where: { id: l.id },
          data: { basic_rate: results[i].rate },
        });
      }
      await tx.stockEntry.update({
        where: { id },
        data: {
          // Không lùi ngày (Overview mục 9, quyết định 2): ngày chứng từ = ngày submit.
          posting_date: businessToday(),
          docstatus: DocStatus.SUBMITTED,
          updated_by: RequestContext.userId,
        },
      });
    });
    await this.jobs.enqueue(STOCK_CHECK_LOW, { voucher_id: id }); // sau commit
    return this.get(id);
  }

  /** Cancel: đảo ngược sổ kho, không xoá gì. */
  async cancel(id: string): Promise<StockEntryRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'stock_entry', id, LABEL),
        DocStatus.SUBMITTED,
        'cancel',
      );
      await this.ledger.cancel(tx, StockVoucherType.STOCK_ENTRY, id);
      await tx.stockEntry.update({
        where: { id },
        data: {
          docstatus: DocStatus.CANCELLED,
          updated_by: RequestContext.userId,
        },
      });
    });
    await this.jobs.enqueue(STOCK_CHECK_LOW, { voucher_id: id }); // sau commit
    return this.get(id);
  }

  /** Kiểm tra dòng + đổi sang dữ liệu lưu DB. Gom mọi lỗi rồi trả 400 một lần. */
  private async prepareLines(
    tx: Tx,
    type: StockEntryType,
    items: StockEntryItemDto[],
  ): Promise<Prisma.StockEntryItemCreateWithoutParentInput[]> {
    const itemIds = [...new Set(items.map((l) => l.item_id))];
    const whIds = [
      ...new Set(
        items
          .flatMap((l) => [l.s_warehouse_id, l.t_warehouse_id])
          .filter((x): x is string => !!x),
      ),
    ];
    const [itemRows, whRows] = await Promise.all([
      tx.item.findMany({ where: { id: { in: itemIds } } }),
      tx.warehouse.findMany({ where: { id: { in: whIds } } }),
    ]);
    const itemById = new Map(itemRows.map((i) => [i.id, i]));
    const whById = new Map(whRows.map((w) => [w.id, w]));

    const errors: string[] = [];
    const lines = items.map((l, i) => {
      const row = `Dòng ${i + 1}`;
      const item = itemById.get(l.item_id);
      if (!item) errors.push(`${row}: item không tồn tại`);
      else if (item.disabled)
        errors.push(`${row}: ${item.item_code} đã ngừng dùng`);
      else if (!item.is_stock_item) {
        errors.push(
          `${row}: ${item.item_code} không phải hàng quản lý tồn kho`,
        );
      }

      const whError = checkWarehouses(type, l);
      if (whError) errors.push(`${row}: ${whError}`);
      for (const whId of [l.s_warehouse_id, l.t_warehouse_id]) {
        if (!whId) continue;
        const wh = whById.get(whId);
        if (!wh) errors.push(`${row}: kho không tồn tại`);
        else if (wh.disabled)
          errors.push(`${row}: kho ${wh.name} đã ngừng dùng`);
      }

      const qty = new D(l.qty);
      if (!qty.gt(0)) errors.push(`${row}: qty phải > 0`);

      const isReceipt = type === StockEntryType.MATERIAL_RECEIPT;
      const rate = isReceipt
        ? l.basic_rate !== undefined
          ? new D(l.basic_rate)
          : (item?.standard_buying_rate ?? new D(0))
        : new D(0); // xuất/chuyển: tính lúc submit

      return {
        idx: i + 1,
        item: { connect: { id: l.item_id } },
        ...(l.s_warehouse_id
          ? { s_warehouse: { connect: { id: l.s_warehouse_id } } }
          : {}),
        ...(l.t_warehouse_id
          ? { t_warehouse: { connect: { id: l.t_warehouse_id } } }
          : {}),
        qty,
        basic_rate: rate,
        created_by: RequestContext.userId,
        updated_by: RequestContext.userId,
      };
    });

    if (errors.length) throw new BadRequestException(errors);
    return lines;
  }
}

import { Controller, Get, Query } from '@nestjs/common';
import { ApiForbiddenResponse, ApiPropertyOptional } from '@nestjs/swagger';
import { Prisma, Role } from '@prisma/client';
import { StockVoucherType, values } from '../../common/erp-enums';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { Roles } from '../../common/auth/roles.decorator';
import { ErrorResponse } from '../../common/dto/response.dto';
import { contains, pageArgs } from '../../common/dto/list-query.dto';
import {
  PaginationQueryDto,
  Paginated,
} from '../../common/dto/pagination-query.dto';
import { ApiCrudController, ApiList } from '../../common/swagger/crud-docs';
import { businessDayStart } from '../../common/time';
import { PrismaService } from '../../prisma/prisma.service';
import { BinView, StockLedgerView } from './stock.view';

class StockFilterDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  item_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  warehouse_id?: string;
}

export class StockBalanceQueryDto extends StockFilterDto {
  /** Tìm theo mã/tên hàng */
  @ApiPropertyOptional()
  @IsOptional()
  q?: string;

  /** true = ẩn dòng tồn 0 */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) => value === 'true' || value === true,
  )
  @IsBoolean()
  in_stock?: boolean;

  /** true = chỉ dòng tồn dưới mức tối thiểu (item.min_qty > 0 và tồn < min_qty) */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) => value === 'true' || value === true,
  )
  @IsBoolean()
  below_min?: boolean;

  /** Một dòng Bin cụ thể (ref_id của thông báo STOCK_LOW) */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  bin_id?: string;
}

export class StockLedgerQueryDto extends StockFilterDto {
  @ApiPropertyOptional({
    enum: values(StockVoucherType),
    enumName: 'StockVoucherType',
  })
  @IsOptional()
  @IsIn(values(StockVoucherType))
  voucher_type?: StockVoucherType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  voucher_id?: string;

  /** Từ ngày (YYYY-MM-DD) */
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({ strict: true })
  from_date?: string;

  /** Đến ngày (YYYY-MM-DD), tính cả ngày đó */
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({ strict: true })
  to_date?: string;
}

const refs = {
  item: { select: { item_code: true, item_name: true } },
  warehouse: { select: { name: true } },
} as const;

const balanceRefs = {
  item: { select: { item_code: true, item_name: true, min_qty: true } },
  warehouse: { select: { name: true } },
} as const;

/** Báo cáo kho đọc thẳng Bin / SLE (Overview 5.9). */
@ApiCrudController('Stock Report')
@Controller('stock')
export class StockReportController {
  constructor(private readonly prisma: PrismaService) {}

  // Stock Balance — mọi role xem được (docs/MiniERP_Roles.md).
  @Get('balance')
  @ApiList(BinView, 'tồn kho theo item × kho (Stock Balance)')
  async balance(@Query() q: StockBalanceQueryDto): Promise<Paginated<unknown>> {
    // Prisma không so sánh cột của 2 bảng → lấy id Bin dưới mức bằng SQL (cùng định nghĩa v_stock_balance).
    const lowIds = q.below_min
      ? (
          await this.prisma.$queryRaw<{ id: string }[]>`
            SELECT b.id FROM "bin" b JOIN "item" it ON it.id = b.item_id
            WHERE it.min_qty > 0 AND b.actual_qty < it.min_qty`
        ).map((r) => r.id)
      : undefined;
    const where: Prisma.BinWhereInput = {
      ...(q.bin_id ? { id: q.bin_id } : {}),
      ...(lowIds ? { AND: [{ id: { in: lowIds } }] } : {}),
      ...(q.item_id ? { item_id: q.item_id } : {}),
      ...(q.warehouse_id ? { warehouse_id: q.warehouse_id } : {}),
      ...(q.in_stock ? { actual_qty: { gt: 0 } } : {}),
      ...(q.q
        ? {
            item: {
              OR: [{ item_code: contains(q.q) }, { item_name: contains(q.q) }],
            },
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.bin.findMany({
        where,
        include: balanceRefs,
        orderBy: [
          { item: { item_code: 'asc' } },
          { warehouse: { name: 'asc' } },
        ],
        ...pageArgs(q),
      }),
      this.prisma.bin.count({ where }),
    ]);
    return {
      data: data.map(({ item, ...b }) => ({
        ...b,
        item: { item_code: item.item_code, item_name: item.item_name },
        min_qty: item.min_qty,
        below_min_qty: item.min_qty.gt(0) && b.actual_qty.lt(item.min_qty),
      })),
      total,
      page: q.page,
      page_size: q.page_size,
    };
  }

  // Stock Ledger — chỉ ADMIN, STOCK. Không hiện SLE đã huỷ (gốc + đảo ngược).
  @Get('ledger')
  @Roles(Role.STOCK)
  @ApiForbiddenResponse({
    type: ErrorResponse,
    description: 'Chỉ ADMIN, STOCK',
  })
  @ApiList(StockLedgerView, 'sổ kho (Stock Ledger) — ADMIN, STOCK')
  async ledger(@Query() q: StockLedgerQueryDto): Promise<Paginated<unknown>> {
    // Mốc ngày tính theo giờ doanh nghiệp (VN), không theo UTC.
    const from = q.from_date ? businessDayStart(q.from_date) : undefined;
    const to = q.to_date ? businessDayStart(q.to_date) : undefined;
    if (to) to.setUTCDate(to.getUTCDate() + 1);
    const where: Prisma.StockLedgerEntryWhereInput = {
      is_cancelled: false,
      ...(q.item_id ? { item_id: q.item_id } : {}),
      ...(q.warehouse_id ? { warehouse_id: q.warehouse_id } : {}),
      ...(q.voucher_type ? { voucher_type: q.voucher_type } : {}),
      ...(q.voucher_id ? { voucher_id: q.voucher_id } : {}),
      ...(from || to
        ? {
            posting_datetime: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lt: to } : {}),
            },
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.stockLedgerEntry.findMany({
        where,
        include: refs,
        orderBy: [{ posting_datetime: 'desc' }, { created_at: 'desc' }],
        ...pageArgs(q),
      }),
      this.prisma.stockLedgerEntry.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }
}

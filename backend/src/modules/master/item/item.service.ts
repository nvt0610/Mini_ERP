import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RequestContext } from '../../../common/context/request-context';
import { contains, pageArgs } from '../../../common/dto/list-query.dto';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import { throwWriteError } from '../../../common/errors/prisma-write-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateItemDto, ItemListQueryDto, UpdateItemDto } from './item.dto';

const itemInclude = {
  item_group: { select: { id: true, name: true } },
  uom: { select: { id: true, name: true } },
} satisfies Prisma.ItemInclude;

export type ItemRow = Prisma.ItemGetPayload<{ include: typeof itemInclude }>;

const LABEL = 'Mặt hàng';

@Injectable()
export class ItemService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: ItemListQueryDto): Promise<Paginated<ItemRow>> {
    const where: Prisma.ItemWhereInput = {
      ...(q.q
        ? { OR: [{ item_code: contains(q.q) }, { item_name: contains(q.q) }] }
        : {}),
      ...(q.disabled !== undefined ? { disabled: q.disabled } : {}),
      ...(q.item_group_id ? { item_group_id: q.item_group_id } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.item.findMany({
        where,
        include: itemInclude,
        orderBy: { item_code: 'asc' },
        ...pageArgs(q),
      }),
      this.prisma.item.count({ where }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size };
  }

  async get(id: string): Promise<ItemRow> {
    const row = await this.prisma.item.findUnique({
      where: { id },
      include: itemInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    return row;
  }

  async create(dto: CreateItemDto): Promise<ItemRow> {
    const actor = RequestContext.userId;
    try {
      return await this.prisma.item.create({
        data: { ...dto, created_by: actor, updated_by: actor },
        include: itemInclude,
      });
    } catch (e) {
      throwWriteError(e, { label: LABEL, op: 'create' });
    }
  }

  async update(id: string, dto: UpdateItemDto): Promise<ItemRow> {
    const current = await this.get(id);

    // Giống ERPNext: đã có sổ kho thì không đổi đơn vị tính / loại hàng kho
    // (sẽ làm sai số lượng và giá vốn đã ghi).
    const changesStockNature =
      (dto.uom_id !== undefined && dto.uom_id !== current.uom_id) ||
      (dto.is_stock_item !== undefined &&
        dto.is_stock_item !== current.is_stock_item);
    if (changesStockNature) {
      const hasLedger = await this.prisma.stockLedgerEntry.findFirst({
        where: { item_id: id },
        select: { id: true },
      });
      if (hasLedger) {
        throw new ConflictException(
          'Mặt hàng đã phát sinh sổ kho — không đổi được uom_id / is_stock_item',
        );
      }
    }

    try {
      return await this.prisma.item.update({
        where: { id },
        data: { ...dto, updated_by: RequestContext.userId },
        include: itemInclude,
      });
    } catch (e) {
      throwWriteError(e, { label: LABEL, op: 'update' });
    }
  }

  /** Chỉ xoá được khi chưa xuất hiện trong chứng từ/sổ kho nào; nếu đã có → disable. */
  async remove(id: string): Promise<void> {
    try {
      await this.prisma.item.delete({ where: { id } });
    } catch (e) {
      throwWriteError(e, { label: LABEL, op: 'delete', canDisable: true });
    }
  }
}

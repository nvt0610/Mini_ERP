import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Type,
} from '@nestjs/common';
import {
  ApiCreate,
  ApiCrudController,
  ApiGetOne,
  ApiList,
  ApiRemove,
  ApiUpdate,
  rolesLabel,
} from '../../../common/swagger/crud-docs';
import { Role } from '@prisma/client';
import { Roles } from '../../../common/auth/roles.decorator';
import { RequestContext } from '../../../common/context/request-context';
import {
  contains,
  ListQueryDto,
  pageArgs,
} from '../../../common/dto/list-query.dto';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import { throwWriteError } from '../../../common/errors/prisma-write-error';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  ItemGroupView,
  ModeOfPaymentView,
  UomView,
  WarehouseView,
} from '../master.view';
import { CreateNamedDto, UpdateNamedDto } from './named-master.dto';

/**
 * Master data chỉ có `name` (+ `disabled` với Warehouse): Item Group, UOM, Warehouse,
 * Mode of Payment. Dùng chung 1 controller sinh theo cấu hình để không lặp CRUD.
 */
export interface NamedMasterOptions {
  path: string;
  tag: string;
  label: string;
  model: 'itemGroup' | 'uom' | 'warehouse' | 'modeOfPayment';
  hasDisabled: boolean;
  /** Class response cho Swagger */
  view: Type<unknown>;
  /** Ngoài ADMIN; ma trận quyền: docs/MiniERP_Roles.md */
  writeRoles: Role[];
}

interface NamedRow {
  id: string;
  name: string;
  disabled?: boolean;
  created_at: Date;
  updated_at: Date;
  created_by: string | null;
  updated_by: string | null;
}

/** Phần chung của các Prisma delegate có cột `name`. */
interface NamedDelegate {
  findMany(args: {
    where: object;
    orderBy: object;
    skip: number;
    take: number;
  }): Promise<NamedRow[]>;
  count(args: { where: object }): Promise<number>;
  findUnique(args: { where: { id: string } }): Promise<NamedRow | null>;
  create(args: { data: object }): Promise<NamedRow>;
  update(args: { where: { id: string }; data: object }): Promise<NamedRow>;
  delete(args: { where: { id: string } }): Promise<NamedRow>;
}

export function createNamedMasterController(
  opts: NamedMasterOptions,
): Type<unknown> {
  const write = [Role.ADMIN, ...opts.writeRoles];
  const who = rolesLabel(opts.writeRoles);
  const errCtx = { label: opts.label, canDisable: opts.hasDisabled };

  @ApiCrudController(opts.tag)
  @Controller(opts.path)
  class NamedMasterController {
    constructor(private readonly prisma: PrismaService) {}

    private get repo(): NamedDelegate {
      return this.prisma[opts.model];
    }

    @Get()
    @ApiList(opts.view, opts.label)
    async list(@Query() q: ListQueryDto): Promise<Paginated<NamedRow>> {
      const where = {
        ...(q.q ? { name: contains(q.q) } : {}),
        ...(opts.hasDisabled && q.disabled !== undefined
          ? { disabled: q.disabled }
          : {}),
      };
      const [data, total] = await Promise.all([
        this.repo.findMany({ where, orderBy: { name: 'asc' }, ...pageArgs(q) }),
        this.repo.count({ where }),
      ]);
      return { data, total, page: q.page, page_size: q.page_size };
    }

    @Get(':id')
    @ApiGetOne(opts.view, opts.label)
    async get(@Param('id', ParseUUIDPipe) id: string): Promise<NamedRow> {
      const row = await this.repo.findUnique({ where: { id } });
      if (!row) throw new NotFoundException(`Không tìm thấy ${opts.label}`);
      return row;
    }

    @Post()
    @ApiCreate(opts.view, opts.label, who)
    @Roles(...write)
    async create(@Body() dto: CreateNamedDto): Promise<NamedRow> {
      const actor = RequestContext.userId;
      try {
        return await this.repo.create({
          data: { name: dto.name, created_by: actor, updated_by: actor },
        });
      } catch (e) {
        throwWriteError(e, { ...errCtx, op: 'create' });
      }
    }

    @Patch(':id')
    @ApiUpdate(opts.view, opts.label, who)
    @Roles(...write)
    async update(
      @Param('id', ParseUUIDPipe) id: string,
      @Body() dto: UpdateNamedDto,
    ): Promise<NamedRow> {
      if (dto.disabled !== undefined && !opts.hasDisabled) {
        throw new BadRequestException(`${opts.label} không có trường disabled`);
      }
      try {
        return await this.repo.update({
          where: { id },
          data: {
            name: dto.name,
            ...(opts.hasDisabled ? { disabled: dto.disabled } : {}),
            updated_by: RequestContext.userId,
          },
        });
      } catch (e) {
        throwWriteError(e, { ...errCtx, op: 'update' });
      }
    }

    /** Chỉ xoá được khi chưa được dùng ở đâu (FK RESTRICT). */
    @Delete(':id')
    @ApiRemove(opts.label, who, opts.hasDisabled)
    @Roles(...write)
    @HttpCode(HttpStatus.NO_CONTENT)
    async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
      try {
        await this.repo.delete({ where: { id } });
      } catch (e) {
        throwWriteError(e, { ...errCtx, op: 'delete' });
      }
    }
  }

  Object.defineProperty(NamedMasterController, 'name', {
    value: `${opts.tag.replace(/\W/g, '')}Controller`,
  });
  return NamedMasterController;
}

export const ItemGroupController = createNamedMasterController({
  path: 'item-groups',
  view: ItemGroupView,
  tag: 'Item Group',
  label: 'Nhóm hàng',
  model: 'itemGroup',
  hasDisabled: false,
  writeRoles: [Role.STOCK],
});

export const UomController = createNamedMasterController({
  path: 'uoms',
  view: UomView,
  tag: 'UOM',
  label: 'Đơn vị tính',
  model: 'uom',
  hasDisabled: false,
  writeRoles: [Role.STOCK],
});

export const WarehouseController = createNamedMasterController({
  path: 'warehouses',
  view: WarehouseView,
  tag: 'Warehouse',
  label: 'Kho',
  model: 'warehouse',
  hasDisabled: true,
  writeRoles: [Role.STOCK],
});

export const ModeOfPaymentController = createNamedMasterController({
  path: 'modes-of-payment',
  view: ModeOfPaymentView,
  tag: 'Mode of Payment',
  label: 'Phương thức thanh toán',
  model: 'modeOfPayment',
  hasDisabled: false,
  writeRoles: [],
});

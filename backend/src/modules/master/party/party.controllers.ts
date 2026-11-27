import {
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
  ValidationPipe,
} from '@nestjs/common';
import { ApiBody } from '@nestjs/swagger';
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
  CreateCustomerDto,
  CreateSupplierDto,
  UpdateCustomerDto,
  UpdateSupplierDto,
} from './party.dto';
import { CustomerView, SupplierView } from '../master.view';

/** Customer và Supplier cùng cấu trúc: <tên>, phone, email, disabled. */
interface PartyOptions {
  path: string;
  tag: string;
  label: string;
  model: 'customer' | 'supplier';
  nameField: 'customer_name' | 'supplier_name';
  createDto: Type<object>;
  view: Type<unknown>;
  updateDto: Type<object>;
  writeRoles: Role[];
}

type PartyRow = Record<string, unknown> & { id: string };

interface PartyDelegate {
  findMany(args: {
    where: object;
    orderBy: object;
    skip: number;
    take: number;
  }): Promise<PartyRow[]>;
  count(args: { where: object }): Promise<number>;
  findUnique(args: { where: { id: string } }): Promise<PartyRow | null>;
  create(args: { data: object }): Promise<PartyRow>;
  update(args: { where: { id: string }; data: object }): Promise<PartyRow>;
  delete(args: { where: { id: string } }): Promise<PartyRow>;
}

const bodyPipe = (expectedType: Type<object>) =>
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    expectedType,
  });

function createPartyController(opts: PartyOptions): Type<unknown> {
  const write = [Role.ADMIN, ...opts.writeRoles];
  const who = rolesLabel(opts.writeRoles);
  const errCtx = { label: opts.label, canDisable: true };

  @ApiCrudController(opts.tag)
  @Controller(opts.path)
  class PartyController {
    constructor(private readonly prisma: PrismaService) {}

    private get repo(): PartyDelegate {
      return this.prisma[opts.model];
    }

    @Get()
    @ApiList(opts.view, opts.label)
    async list(@Query() q: ListQueryDto): Promise<Paginated<PartyRow>> {
      const where = {
        ...(q.q
          ? {
              OR: [
                { [opts.nameField]: contains(q.q) },
                { phone: contains(q.q) },
                { email: contains(q.q) },
              ],
            }
          : {}),
        ...(q.disabled !== undefined ? { disabled: q.disabled } : {}),
      };
      const [data, total] = await Promise.all([
        this.repo.findMany({
          where,
          orderBy: { [opts.nameField]: 'asc' },
          ...pageArgs(q),
        }),
        this.repo.count({ where }),
      ]);
      return { data, total, page: q.page, page_size: q.page_size };
    }

    @Get(':id')
    @ApiGetOne(opts.view, opts.label)
    async get(@Param('id', ParseUUIDPipe) id: string): Promise<PartyRow> {
      const row = await this.repo.findUnique({ where: { id } });
      if (!row) throw new NotFoundException(`Không tìm thấy ${opts.label}`);
      return row;
    }

    @Post()
    @ApiCreate(opts.view, opts.label, who)
    @Roles(...write)
    @ApiBody({ type: opts.createDto })
    async create(
      @Body(bodyPipe(opts.createDto)) dto: object,
    ): Promise<PartyRow> {
      const actor = RequestContext.userId;
      try {
        return await this.repo.create({
          data: { ...dto, created_by: actor, updated_by: actor },
        });
      } catch (e) {
        throwWriteError(e, { ...errCtx, op: 'create' });
      }
    }

    @Patch(':id')
    @ApiUpdate(opts.view, opts.label, who)
    @Roles(...write)
    @ApiBody({ type: opts.updateDto })
    async update(
      @Param('id', ParseUUIDPipe) id: string,
      @Body(bodyPipe(opts.updateDto)) dto: object,
    ): Promise<PartyRow> {
      try {
        return await this.repo.update({
          where: { id },
          data: { ...dto, updated_by: RequestContext.userId },
        });
      } catch (e) {
        throwWriteError(e, { ...errCtx, op: 'update' });
      }
    }

    /** Chỉ xoá được khi chưa có chứng từ nào dùng; nếu đã có → disable. */
    @Delete(':id')
    @ApiRemove(opts.label, who, true)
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

  Object.defineProperty(PartyController, 'name', {
    value: `${opts.tag}Controller`,
  });
  return PartyController;
}

export const CustomerController = createPartyController({
  path: 'customers',
  view: CustomerView,
  tag: 'Customer',
  label: 'Khách hàng',
  model: 'customer',
  nameField: 'customer_name',
  createDto: CreateCustomerDto,
  updateDto: UpdateCustomerDto,
  writeRoles: [Role.SALES],
});

export const SupplierController = createPartyController({
  path: 'suppliers',
  view: SupplierView,
  tag: 'Supplier',
  label: 'Nhà cung cấp',
  model: 'supplier',
  nameField: 'supplier_name',
  createDto: CreateSupplierDto,
  updateDto: UpdateSupplierDto,
  writeRoles: [Role.PURCHASE],
});

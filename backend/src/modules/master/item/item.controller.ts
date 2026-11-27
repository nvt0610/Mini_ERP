import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
import { ItemView } from '../master.view';
import { Role } from '@prisma/client';
import { Roles } from '../../../common/auth/roles.decorator';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import { CreateItemDto, ItemListQueryDto, UpdateItemDto } from './item.dto';
import { ItemRow, ItemService } from './item.service';

const LABEL = 'Mặt hàng';
const WHO = rolesLabel([Role.STOCK]);

/** Đọc: mọi user đã đăng nhập. Ghi: ADMIN, STOCK (docs/MiniERP_Roles.md). */
@ApiCrudController('Item')
@Controller('items')
export class ItemController {
  constructor(private readonly items: ItemService) {}

  @Get()
  @ApiList(ItemView, LABEL)
  list(@Query() q: ItemListQueryDto): Promise<Paginated<ItemRow>> {
    return this.items.list(q);
  }

  @Get(':id')
  @ApiGetOne(ItemView, LABEL)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<ItemRow> {
    return this.items.get(id);
  }

  @Post()
  @ApiCreate(ItemView, LABEL, WHO)
  @Roles(Role.STOCK)
  create(@Body() dto: CreateItemDto): Promise<ItemRow> {
    return this.items.create(dto);
  }

  @Patch(':id')
  @ApiUpdate(
    ItemView,
    LABEL,
    WHO,
    'item_code không sửa được. Đã có sổ kho thì không đổi uom_id / is_stock_item (409).',
  )
  @Roles(Role.STOCK)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateItemDto,
  ): Promise<ItemRow> {
    return this.items.update(id, dto);
  }

  @Delete(':id')
  @ApiRemove(LABEL, WHO, true)
  @Roles(Role.STOCK)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.items.remove(id);
  }
}

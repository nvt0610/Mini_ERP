import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../common/auth/roles.decorator';
import { ErrorResponse } from '../../../common/dto/response.dto';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import {
  ApiCreate,
  ApiCrudController,
  ApiGetOne,
  ApiList,
  ApiRemove,
  ApiUpdate,
  rolesLabel,
} from '../../../common/swagger/crud-docs';
import { StockEntryView } from '../stock.view';
import { StockEntryDto, StockEntryListQueryDto } from './stock-entry.dto';
import { StockEntryRow, StockEntryService } from './stock-entry.service';

const LABEL = 'Stock Entry';
const WHO = rolesLabel([Role.STOCK]);

/** Chỉ ADMIN, STOCK (docs/MiniERP_Roles.md: các role khác không truy cập). */
@ApiCrudController('Stock Entry')
@ApiForbiddenResponse({ type: ErrorResponse, description: 'Chỉ ADMIN, STOCK' })
@Roles(Role.STOCK)
@Controller('stock-entries')
export class StockEntryController {
  constructor(private readonly entries: StockEntryService) {}

  @Get()
  @ApiList(StockEntryView, LABEL)
  list(@Query() q: StockEntryListQueryDto): Promise<Paginated<StockEntryRow>> {
    return this.entries.list(q);
  }

  @Get(':id')
  @ApiGetOne(StockEntryView, LABEL)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<StockEntryRow> {
    return this.entries.get(id);
  }

  @Post()
  @ApiCreate(StockEntryView, `${LABEL} (Draft)`, WHO)
  create(@Body() dto: StockEntryDto): Promise<StockEntryRow> {
    return this.entries.create(dto);
  }

  @Put(':id')
  @ApiUpdate(
    StockEntryView,
    `${LABEL} Draft`,
    WHO,
    'Thay toàn bộ header và dòng. Chỉ khi docstatus = 0.',
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StockEntryDto,
  ): Promise<StockEntryRow> {
    return this.entries.update(id, dto);
  }

  @Delete(':id')
  @ApiRemove(`${LABEL} Draft`, WHO, false)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.entries.remove(id);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: `Submit ${LABEL} (${WHO})`,
    description:
      'Ghi sổ kho + cập nhật tồn trong 1 transaction. Xuất vượt tồn → 400, không có gì được ghi.',
  })
  @ApiOkResponse({ type: StockEntryView })
  @ApiNotFoundResponse({ type: ErrorResponse })
  @ApiConflictResponse({
    type: ErrorResponse,
    description: 'Không ở trạng thái Draft',
  })
  submit(@Param('id', ParseUUIDPipe) id: string): Promise<StockEntryRow> {
    return this.entries.submit(id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: `Cancel ${LABEL} (${WHO})`,
    description:
      'Đảo ngược sổ kho (không xoá). Huỷ chứng từ nhập khi hàng đã xuất → 400 vì sẽ âm kho.',
  })
  @ApiOkResponse({ type: StockEntryView })
  @ApiNotFoundResponse({ type: ErrorResponse })
  @ApiConflictResponse({
    type: ErrorResponse,
    description: 'Không ở trạng thái Submitted',
  })
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<StockEntryRow> {
    return this.entries.cancel(id);
  }
}

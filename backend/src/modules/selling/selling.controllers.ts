import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { DocumentConnectionsService } from '../../common/document/connections.service';
import {
  ApiConnections,
  ConnectionsView,
} from '../../common/document/connections.view';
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
import { ApiForbiddenResponse } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/auth/roles.decorator';
import { Paginated } from '../../common/dto/pagination-query.dto';
import { ErrorResponse } from '../../common/dto/response.dto';
import {
  ApiCreate,
  ApiCrudController,
  ApiGetOne,
  ApiList,
  ApiRemove,
  ApiUpdate,
} from '../../common/swagger/crud-docs';
import { ApiDocAction } from '../../common/swagger/doc-docs';
import {
  SalesOrderListQueryDto,
  DeliveryNoteListQueryDto,
  SalesInvoiceListQueryDto,
  MakeSalesReturnDto,
  SalesInvoiceDto,
  SalesOrderDto,
  DeliveryNoteDto,
} from './selling.dto';
import {
  SalesInvoiceRow,
  SalesOrderRow,
  DeliveryNoteRow,
} from './selling.shared';
import {
  SalesInvoiceView,
  SalesOrderView,
  DeliveryNoteView,
} from './selling.view';
import { SalesInvoiceService } from './sales-invoice/sales-invoice.service';
import { SalesOrderService } from './sales-order/sales-order.service';
import { DeliveryNoteService } from './delivery-note/delivery-note.service';

/**
 * Quyền theo docs/MiniERP_Roles.md: ghi = ADMIN, SALES; STOCK chỉ xem SO, DN.
 * `@Roles` trên method ghi đè `@Roles` của class.
 */
const W = 'ADMIN, SALES';
const forbidden = ApiForbiddenResponse({
  type: ErrorResponse,
  description: 'Không đủ quyền',
});

@ApiCrudController('Sales Order')
@Controller('sales-orders')
@Roles(Role.SALES, Role.STOCK)
export class SalesOrderController {
  constructor(
    private readonly s: SalesOrderService,
    private readonly links: DocumentConnectionsService,
  ) {}

  @Get()
  @ApiList(SalesOrderView, 'Sales Order (ADMIN, SALES, STOCK)')
  @forbidden
  list(@Query() q: SalesOrderListQueryDto): Promise<Paginated<SalesOrderRow>> {
    return this.s.list(q);
  }

  @Get(':id')
  @ApiGetOne(SalesOrderView, 'Sales Order')
  @forbidden
  get(@Param('id', ParseUUIDPipe) id: string): Promise<SalesOrderRow> {
    return this.s.get(id);
  }

  @Get(':id/connections')
  @ApiConnections('Sales Order')
  @forbidden
  async connections(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<ConnectionsView> {
    return this.links.salesOrder(id, user);
  }

  @Post()
  @Roles(Role.SALES)
  @ApiCreate(SalesOrderView, 'Sales Order (Draft)', W)
  create(@Body() dto: SalesOrderDto): Promise<SalesOrderRow> {
    return this.s.create(dto);
  }

  @Put(':id')
  @Roles(Role.SALES)
  @ApiUpdate(
    SalesOrderView,
    'Sales Order Draft',
    W,
    'Thay toàn bộ header và dòng.',
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SalesOrderDto,
  ): Promise<SalesOrderRow> {
    return this.s.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.SALES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiRemove('Sales Order Draft', W, false)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.s.remove(id);
  }

  @Post(':id/submit')
  @Roles(Role.SALES)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    SalesOrderView,
    `Submit Sales Order (${W})`,
    'Khoá SO, status → To Receive and Bill.',
  )
  @forbidden
  submit(@Param('id', ParseUUIDPipe) id: string): Promise<SalesOrderRow> {
    return this.s.submit(id);
  }

  @Post(':id/cancel')
  @Roles(Role.SALES)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    SalesOrderView,
    `Cancel Sales Order (${W})`,
    'Bị chặn nếu còn DN / SINV đã submit lấy từ SO.',
  )
  @forbidden
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<SalesOrderRow> {
    return this.s.cancel(id);
  }

  @Post(':id/close')
  @Roles(Role.SALES)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    SalesOrderView,
    `Đóng Sales Order (${W})`,
    'Status → Closed: không giao/lên hoá đơn tiếp (vd. trả hàng để hoàn tiền).',
  )
  @forbidden
  close(@Param('id', ParseUUIDPipe) id: string): Promise<SalesOrderRow> {
    return this.s.close(id);
  }

  @Post(':id/reopen')
  @Roles(Role.SALES)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    SalesOrderView,
    `Mở lại Sales Order (${W})`,
    'Bỏ Closed, status tính lại theo tiến độ.',
  )
  @forbidden
  reopen(@Param('id', ParseUUIDPipe) id: string): Promise<SalesOrderRow> {
    return this.s.reopen(id);
  }
}

@ApiCrudController('Delivery Note')
@Controller('delivery-notes')
@Roles(Role.SALES, Role.STOCK)
export class DeliveryNoteController {
  constructor(
    private readonly s: DeliveryNoteService,
    private readonly links: DocumentConnectionsService,
  ) {}

  @Get()
  @ApiList(DeliveryNoteView, 'Delivery Note (ADMIN, SALES, STOCK)')
  @forbidden
  list(
    @Query() q: DeliveryNoteListQueryDto,
  ): Promise<Paginated<DeliveryNoteRow>> {
    return this.s.list(q);
  }

  @Get(':id')
  @ApiGetOne(DeliveryNoteView, 'Delivery Note')
  @forbidden
  get(@Param('id', ParseUUIDPipe) id: string): Promise<DeliveryNoteRow> {
    return this.s.get(id);
  }

  @Get(':id/connections')
  @ApiConnections('Delivery Note')
  @forbidden
  async connections(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<ConnectionsView> {
    return this.links.deliveryNote(id, user);
  }

  @Post()
  @Roles(Role.SALES)
  @ApiCreate(DeliveryNoteView, 'Delivery Note (Draft)', W)
  create(@Body() dto: DeliveryNoteDto): Promise<DeliveryNoteRow> {
    return this.s.create(dto);
  }

  @Post('from-sales-order/:soId')
  @Roles(Role.SALES)
  @ApiDocAction(
    DeliveryNoteView,
    `Tạo DN Draft từ SO (${W})`,
    'Mỗi dòng = phần chưa giao (qty − delivered_qty), giữ link dòng SO.',
    true,
  )
  @forbidden
  fromSalesOrder(
    @Param('soId', ParseUUIDPipe) soId: string,
  ): Promise<DeliveryNoteRow> {
    return this.s.createFromSalesOrder(soId);
  }

  @Put(':id')
  @Roles(Role.SALES)
  @ApiUpdate(
    DeliveryNoteView,
    'Delivery Note Draft',
    W,
    'Thay toàn bộ dòng. Phiếu trả không sửa được (xoá rồi tạo lại).',
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeliveryNoteDto,
  ): Promise<DeliveryNoteRow> {
    return this.s.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.SALES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiRemove('Delivery Note Draft', W, false)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.s.remove(id);
  }

  @Post(':id/make-return')
  @Roles(Role.SALES)
  @ApiDocAction(
    DeliveryNoteView,
    `Tạo phiếu trả hàng Draft (${W})`,
    'Từ DN đã submit. qty lưu số âm, giá và kho theo dòng gốc. Bỏ trống items = trả toàn bộ phần còn lại.',
    true,
  )
  @forbidden
  makeReturn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MakeSalesReturnDto,
  ): Promise<DeliveryNoteRow> {
    return this.s.makeReturn(id, dto);
  }

  @Post(':id/submit')
  @Roles(Role.SALES)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    DeliveryNoteView,
    `Submit Delivery Note (${W})`,
    'Xuất kho theo giá vốn bình quân (chặn âm kho) + cộng delivered_qty dòng SO. Phiếu khách trả: nhập lại kho theo giá vốn lúc xuất, trừ delivered_qty, cộng returned_qty.',
  )
  @forbidden
  submit(@Param('id', ParseUUIDPipe) id: string): Promise<DeliveryNoteRow> {
    return this.s.submit(id);
  }

  @Post(':id/cancel')
  @Roles(Role.SALES)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    DeliveryNoteView,
    `Cancel Delivery Note (${W})`,
    'Đảo ngược sổ kho và số lượng trên SO. Bị chặn nếu còn SINV / phiếu trả đã submit. Huỷ phiếu khách trả bị chặn nếu đã giao bù hoặc không đủ tồn để xuất lại.',
  )
  @forbidden
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<DeliveryNoteRow> {
    return this.s.cancel(id);
  }
}

@ApiCrudController('Sales Invoice')
@Controller('sales-invoices')
@Roles(Role.SALES)
export class SalesInvoiceController {
  constructor(
    private readonly s: SalesInvoiceService,
    private readonly links: DocumentConnectionsService,
  ) {}

  @Get()
  @ApiList(SalesInvoiceView, `Sales Invoice (${W})`)
  @forbidden
  list(
    @Query() q: SalesInvoiceListQueryDto,
  ): Promise<Paginated<SalesInvoiceRow>> {
    return this.s.list(q);
  }

  @Get(':id')
  @ApiGetOne(SalesInvoiceView, 'Sales Invoice')
  @forbidden
  get(@Param('id', ParseUUIDPipe) id: string): Promise<SalesInvoiceRow> {
    return this.s.get(id);
  }

  @Get(':id/connections')
  @ApiConnections('Sales Invoice')
  @forbidden
  async connections(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<ConnectionsView> {
    return this.links.salesInvoice(id, user);
  }

  @Post()
  @ApiCreate(SalesInvoiceView, 'Sales Invoice (Draft)', W)
  create(@Body() dto: SalesInvoiceDto): Promise<SalesInvoiceRow> {
    return this.s.create(dto);
  }

  @Post('from-delivery-note/:dnId')
  @ApiDocAction(
    SalesInvoiceView,
    `Tạo SINV Draft từ DN (${W})`,
    'Mỗi dòng = phần chưa lên hoá đơn (qty − billed_qty), giữ link dòng DN và dòng SO.',
    true,
  )
  @forbidden
  fromDeliveryNote(
    @Param('dnId', ParseUUIDPipe) dnId: string,
  ): Promise<SalesInvoiceRow> {
    return this.s.createFromDeliveryNote(dnId);
  }

  @Put(':id')
  @ApiUpdate(
    SalesInvoiceView,
    'Sales Invoice Draft',
    W,
    'Thay toàn bộ header và dòng.',
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SalesInvoiceDto,
  ): Promise<SalesInvoiceRow> {
    return this.s.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiRemove('Sales Invoice Draft', W, false)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.s.remove(id);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    SalesInvoiceView,
    `Submit Sales Invoice (${W})`,
    'outstanding_amount = grand_total; cộng billed_qty dòng DN, SO.',
  )
  @forbidden
  submit(@Param('id', ParseUUIDPipe) id: string): Promise<SalesInvoiceRow> {
    return this.s.submit(id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    SalesInvoiceView,
    `Cancel Sales Invoice (${W})`,
    'Bị chặn nếu đã có phiếu thu đã submit.',
  )
  @forbidden
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<SalesInvoiceRow> {
    return this.s.cancel(id);
  }
}

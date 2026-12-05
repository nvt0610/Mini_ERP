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
  PurchaseOrderListQueryDto,
  PurchaseReceiptListQueryDto,
  PurchaseInvoiceListQueryDto,
  MakeReturnDto,
  PurchaseInvoiceDto,
  PurchaseOrderDto,
  PurchaseReceiptDto,
} from './buying.dto';
import {
  PurchaseInvoiceRow,
  PurchaseOrderRow,
  PurchaseReceiptRow,
} from './buying.shared';
import {
  PurchaseInvoiceView,
  PurchaseOrderView,
  PurchaseReceiptView,
} from './buying.view';
import { PurchaseInvoiceService } from './purchase-invoice/purchase-invoice.service';
import { PurchaseOrderService } from './purchase-order/purchase-order.service';
import { PurchaseReceiptService } from './purchase-receipt/purchase-receipt.service';

/**
 * Quyền theo docs/MiniERP_Roles.md: ghi = ADMIN, PURCHASE; STOCK chỉ xem PO, PR.
 * `@Roles` trên method ghi đè `@Roles` của class.
 */
const W = 'ADMIN, PURCHASE';
const forbidden = ApiForbiddenResponse({
  type: ErrorResponse,
  description: 'Không đủ quyền',
});

@ApiCrudController('Purchase Order')
@Controller('purchase-orders')
@Roles(Role.PURCHASE, Role.STOCK)
export class PurchaseOrderController {
  constructor(
    private readonly s: PurchaseOrderService,
    private readonly links: DocumentConnectionsService,
  ) {}

  @Get()
  @ApiList(PurchaseOrderView, 'Purchase Order (ADMIN, PURCHASE, STOCK)')
  @forbidden
  list(
    @Query() q: PurchaseOrderListQueryDto,
  ): Promise<Paginated<PurchaseOrderRow>> {
    return this.s.list(q);
  }

  @Get(':id')
  @ApiGetOne(PurchaseOrderView, 'Purchase Order')
  @forbidden
  get(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseOrderRow> {
    return this.s.get(id);
  }

  @Get(':id/connections')
  @ApiConnections('Purchase Order')
  @forbidden
  async connections(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<ConnectionsView> {
    return this.links.purchaseOrder(id, user);
  }

  @Post()
  @Roles(Role.PURCHASE)
  @ApiCreate(PurchaseOrderView, 'Purchase Order (Draft)', W)
  create(@Body() dto: PurchaseOrderDto): Promise<PurchaseOrderRow> {
    return this.s.create(dto);
  }

  @Put(':id')
  @Roles(Role.PURCHASE)
  @ApiUpdate(
    PurchaseOrderView,
    'Purchase Order Draft',
    W,
    'Thay toàn bộ header và dòng.',
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PurchaseOrderDto,
  ): Promise<PurchaseOrderRow> {
    return this.s.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.PURCHASE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiRemove('Purchase Order Draft', W, false)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.s.remove(id);
  }

  @Post(':id/submit')
  @Roles(Role.PURCHASE)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PurchaseOrderView,
    `Submit Purchase Order (${W})`,
    'Khoá PO, status → To Receive and Bill.',
  )
  @forbidden
  submit(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseOrderRow> {
    return this.s.submit(id);
  }

  @Post(':id/cancel')
  @Roles(Role.PURCHASE)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PurchaseOrderView,
    `Cancel Purchase Order (${W})`,
    'Bị chặn nếu còn PR / PINV đã submit lấy từ PO.',
  )
  @forbidden
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseOrderRow> {
    return this.s.cancel(id);
  }

  @Post(':id/close')
  @Roles(Role.PURCHASE)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PurchaseOrderView,
    `Đóng Purchase Order (${W})`,
    'Status → Closed: không nhận/lên hoá đơn tiếp (vd. trả hàng để hoàn tiền).',
  )
  @forbidden
  close(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseOrderRow> {
    return this.s.close(id);
  }

  @Post(':id/reopen')
  @Roles(Role.PURCHASE)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PurchaseOrderView,
    `Mở lại Purchase Order (${W})`,
    'Bỏ Closed, status tính lại theo tiến độ.',
  )
  @forbidden
  reopen(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseOrderRow> {
    return this.s.reopen(id);
  }
}

@ApiCrudController('Purchase Receipt')
@Controller('purchase-receipts')
@Roles(Role.PURCHASE, Role.STOCK)
export class PurchaseReceiptController {
  constructor(
    private readonly s: PurchaseReceiptService,
    private readonly links: DocumentConnectionsService,
  ) {}

  @Get()
  @ApiList(PurchaseReceiptView, 'Purchase Receipt (ADMIN, PURCHASE, STOCK)')
  @forbidden
  list(
    @Query() q: PurchaseReceiptListQueryDto,
  ): Promise<Paginated<PurchaseReceiptRow>> {
    return this.s.list(q);
  }

  @Get(':id')
  @ApiGetOne(PurchaseReceiptView, 'Purchase Receipt')
  @forbidden
  get(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseReceiptRow> {
    return this.s.get(id);
  }

  @Get(':id/connections')
  @ApiConnections('Purchase Receipt')
  @forbidden
  async connections(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<ConnectionsView> {
    return this.links.purchaseReceipt(id, user);
  }

  @Post()
  @Roles(Role.PURCHASE)
  @ApiCreate(PurchaseReceiptView, 'Purchase Receipt (Draft)', W)
  create(@Body() dto: PurchaseReceiptDto): Promise<PurchaseReceiptRow> {
    return this.s.create(dto);
  }

  @Post('from-purchase-order/:poId')
  @Roles(Role.PURCHASE)
  @ApiDocAction(
    PurchaseReceiptView,
    `Tạo PR Draft từ PO (${W})`,
    'Mỗi dòng = phần chưa nhận (qty − received_qty), giữ link dòng PO.',
    true,
  )
  @forbidden
  fromPurchaseOrder(
    @Param('poId', ParseUUIDPipe) poId: string,
  ): Promise<PurchaseReceiptRow> {
    return this.s.createFromPurchaseOrder(poId);
  }

  @Put(':id')
  @Roles(Role.PURCHASE)
  @ApiUpdate(
    PurchaseReceiptView,
    'Purchase Receipt Draft',
    W,
    'Thay toàn bộ dòng. Phiếu trả không sửa được (xoá rồi tạo lại).',
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PurchaseReceiptDto,
  ): Promise<PurchaseReceiptRow> {
    return this.s.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.PURCHASE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiRemove('Purchase Receipt Draft', W, false)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.s.remove(id);
  }

  @Post(':id/make-return')
  @Roles(Role.PURCHASE)
  @ApiDocAction(
    PurchaseReceiptView,
    `Tạo phiếu trả hàng Draft (${W})`,
    'Từ PR đã submit. qty lưu số âm, giá và kho theo dòng gốc. Bỏ trống items = trả toàn bộ phần còn lại.',
    true,
  )
  @forbidden
  makeReturn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MakeReturnDto,
  ): Promise<PurchaseReceiptRow> {
    return this.s.makeReturn(id, dto);
  }

  @Post(':id/submit')
  @Roles(Role.PURCHASE)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PurchaseReceiptView,
    `Submit Purchase Receipt (${W})`,
    'Nhập kho (ghi sổ, giá vốn bình quân) + cộng received_qty dòng PO. Phiếu trả: xuất kho theo giá gốc, trừ received_qty, cộng returned_qty.',
  )
  @forbidden
  submit(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseReceiptRow> {
    return this.s.submit(id);
  }

  @Post(':id/cancel')
  @Roles(Role.PURCHASE)
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PurchaseReceiptView,
    `Cancel Purchase Receipt (${W})`,
    'Đảo ngược sổ kho và số lượng trên PO. Bị chặn nếu còn PINV / phiếu trả đã submit, hoặc hàng đã xuất (âm kho).',
  )
  @forbidden
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseReceiptRow> {
    return this.s.cancel(id);
  }
}

@ApiCrudController('Purchase Invoice')
@Controller('purchase-invoices')
@Roles(Role.PURCHASE)
export class PurchaseInvoiceController {
  constructor(
    private readonly s: PurchaseInvoiceService,
    private readonly links: DocumentConnectionsService,
  ) {}

  @Get()
  @ApiList(PurchaseInvoiceView, `Purchase Invoice (${W})`)
  @forbidden
  list(
    @Query() q: PurchaseInvoiceListQueryDto,
  ): Promise<Paginated<PurchaseInvoiceRow>> {
    return this.s.list(q);
  }

  @Get(':id')
  @ApiGetOne(PurchaseInvoiceView, 'Purchase Invoice')
  @forbidden
  get(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseInvoiceRow> {
    return this.s.get(id);
  }

  @Get(':id/connections')
  @ApiConnections('Purchase Invoice')
  @forbidden
  async connections(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<ConnectionsView> {
    return this.links.purchaseInvoice(id, user);
  }

  @Post()
  @ApiCreate(PurchaseInvoiceView, 'Purchase Invoice (Draft)', W)
  create(@Body() dto: PurchaseInvoiceDto): Promise<PurchaseInvoiceRow> {
    return this.s.create(dto);
  }

  @Post('from-purchase-receipt/:prId')
  @ApiDocAction(
    PurchaseInvoiceView,
    `Tạo PINV Draft từ PR (${W})`,
    'Mỗi dòng = phần chưa lên hoá đơn (qty − billed_qty), giữ link dòng PR và dòng PO.',
    true,
  )
  @forbidden
  fromPurchaseReceipt(
    @Param('prId', ParseUUIDPipe) prId: string,
  ): Promise<PurchaseInvoiceRow> {
    return this.s.createFromPurchaseReceipt(prId);
  }

  @Put(':id')
  @ApiUpdate(
    PurchaseInvoiceView,
    'Purchase Invoice Draft',
    W,
    'Thay toàn bộ header và dòng.',
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PurchaseInvoiceDto,
  ): Promise<PurchaseInvoiceRow> {
    return this.s.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiRemove('Purchase Invoice Draft', W, false)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.s.remove(id);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PurchaseInvoiceView,
    `Submit Purchase Invoice (${W})`,
    'outstanding_amount = grand_total; cộng billed_qty dòng PR, PO.',
  )
  @forbidden
  submit(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseInvoiceRow> {
    return this.s.submit(id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PurchaseInvoiceView,
    `Cancel Purchase Invoice (${W})`,
    'Bị chặn nếu đã có phiếu chi đã submit.',
  )
  @forbidden
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<PurchaseInvoiceRow> {
    return this.s.cancel(id);
  }
}

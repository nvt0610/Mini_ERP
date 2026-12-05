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
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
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
import { AccountsService, AgingReport } from './accounts.service';
import {
  AgingQueryDto,
  PaymentEntryDto,
  PaymentListQueryDto,
} from './payment.dto';
import { PaymentEntryRow, PaymentEntryService } from './payment-entry.service';
import {
  AgingReportView,
  OverdueRefreshView,
  PaymentEntryView,
} from './payment.view';

const W = 'Receive: ADMIN, SALES · Pay: ADMIN, PURCHASE';
const forbidden = ApiForbiddenResponse({
  type: ErrorResponse,
  description: 'Phiếu thu cần SALES, phiếu chi cần PURCHASE',
});

/**
 * Phiếu thu (Receive ↔ Sales Invoice) / phiếu chi (Pay ↔ Purchase Invoice).
 * Guard cho SALES hoặc PURCHASE vào; service kiểm tra đúng loại phiếu theo role.
 */
@ApiCrudController('Payment Entry')
@Controller('payment-entries')
@Roles(Role.SALES, Role.PURCHASE)
export class PaymentEntryController {
  constructor(
    private readonly s: PaymentEntryService,
    private readonly links: DocumentConnectionsService,
  ) {}

  @Get()
  @ApiList(PaymentEntryView, 'Payment Entry (chỉ loại phiếu mình có quyền)')
  @forbidden
  list(@Query() q: PaymentListQueryDto): Promise<Paginated<PaymentEntryRow>> {
    return this.s.list(q);
  }

  @Get(':id')
  @ApiGetOne(PaymentEntryView, 'Payment Entry')
  @forbidden
  get(@Param('id', ParseUUIDPipe) id: string): Promise<PaymentEntryRow> {
    return this.s.get(id);
  }

  @Get(':id/connections')
  @ApiConnections('Payment Entry')
  @forbidden
  async connections(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<ConnectionsView> {
    await this.s.get(id); // 404 / 403 theo loại phiếu như GET :id
    return this.links.paymentEntry(id, user);
  }

  @Post()
  @ApiCreate(PaymentEntryView, 'Payment Entry (Draft)', W)
  create(@Body() dto: PaymentEntryDto): Promise<PaymentEntryRow> {
    return this.s.create(dto);
  }

  @Put(':id')
  @ApiUpdate(
    PaymentEntryView,
    'Payment Entry Draft',
    W,
    'payment_type, party lấy theo hoá đơn, không gửi từ client.',
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PaymentEntryDto,
  ): Promise<PaymentEntryRow> {
    return this.s.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiRemove('Payment Entry Draft', W, false)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.s.remove(id);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PaymentEntryView,
    `Submit Payment Entry (${W})`,
    'Trừ outstanding_amount của hoá đơn, status → Partly Paid / Paid. Vượt số còn nợ → 400.',
  )
  @forbidden
  submit(@Param('id', ParseUUIDPipe) id: string): Promise<PaymentEntryRow> {
    return this.s.submit(id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiDocAction(
    PaymentEntryView,
    `Cancel Payment Entry (${W})`,
    'Cộng lại outstanding_amount, tính lại status hoá đơn.',
  )
  @forbidden
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<PaymentEntryRow> {
    return this.s.cancel(id);
  }
}

@ApiCrudController('Accounts')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly s: AccountsService) {}

  @Get('receivable')
  @Roles(Role.SALES)
  @ApiOperation({
    summary: 'Công nợ phải thu theo khách hàng + tuổi nợ (ADMIN, SALES)',
    description:
      'Hoá đơn bán đã submit còn nợ, nhóm 0–30 / 31–60 / >60 ngày tính từ hạn thanh toán (không có hạn thì từ ngày hoá đơn).',
  })
  @ApiOkResponse({ type: AgingReportView })
  @forbidden
  receivable(@Query() q: AgingQueryDto): Promise<AgingReport> {
    return this.s.receivable(q.party_id);
  }

  @Get('payable')
  @Roles(Role.PURCHASE)
  @ApiOperation({
    summary: 'Công nợ phải trả theo nhà cung cấp + tuổi nợ (ADMIN, PURCHASE)',
  })
  @ApiOkResponse({ type: AgingReportView })
  @forbidden
  payable(@Query() q: AgingQueryDto): Promise<AgingReport> {
    return this.s.payable(q.party_id);
  }

  @Post('refresh-overdue')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đánh dấu Overdue cho hoá đơn quá hạn còn nợ (ADMIN)',
    description:
      'Chạy hằng ngày. Hiện gọi tay/cron ngoài; sẽ chuyển sang BullMQ job (Overview 5.8).',
  })
  @ApiOkResponse({ type: OverdueRefreshView })
  @forbidden
  refreshOverdue(): Promise<{
    sales_invoices: number;
    purchase_invoices: number;
  }> {
    return this.s.refreshOverdue();
  }
}

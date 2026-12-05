import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/auth/roles.decorator';
import { ErrorResponse } from '../../common/dto/response.dto';
import { ApiCrudController } from '../../common/swagger/crud-docs';
import {
  IntegrityReportView,
  RegisterPageView,
  RegisterQueryDto,
} from './report.dto';
import { IntegrityReport, IntegrityService } from './integrity.service';
import { RegisterPage, RegisterService } from './register.service';

/** Bảng kê (docs/MiniERP_Roles.md mục 4 — Báo cáo). */
@ApiCrudController('Report')
@ApiForbiddenResponse({ type: ErrorResponse, description: 'Không đủ quyền' })
@Controller('reports')
export class ReportController {
  constructor(
    private readonly registers: RegisterService,
    private readonly integrity: IntegrityService,
  ) {}

  @Get('sales-register')
  @Roles(Role.SALES)
  @ApiOperation({
    summary: 'Sales Register — bảng kê hoá đơn bán (ADMIN, SALES)',
    description:
      'Đọc view v_sales_register. Kèm tổng tiền / đã thu / còn nợ của toàn bộ kết quả lọc.',
  })
  @ApiOkResponse({ type: RegisterPageView })
  sales(@Query() q: RegisterQueryDto): Promise<RegisterPage> {
    return this.registers.register('sales', q);
  }

  @Get('purchase-register')
  @Roles(Role.PURCHASE)
  @ApiOperation({
    summary: 'Purchase Register — bảng kê hoá đơn mua (ADMIN, PURCHASE)',
    description: 'Đọc view v_purchase_register.',
  })
  @ApiOkResponse({ type: RegisterPageView })
  purchase(@Query() q: RegisterQueryDto): Promise<RegisterPage> {
    return this.registers.register('purchase', q);
  }

  @Get('integrity')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Kiểm tra toàn vẹn dữ liệu (ADMIN)',
    description:
      'So số đang lưu với số tính lại từ chứng từ: Bin = Σ sổ kho, công nợ hoá đơn = tổng − thanh toán, received/delivered/billed_qty trên PO/SO. Chỉ đọc. Job chạy 01:00 hằng ngày và báo ADMIN khi lệch.',
  })
  @ApiOkResponse({ type: IntegrityReportView })
  integrityCheck(): Promise<IntegrityReport> {
    return this.integrity.run(false);
  }
}

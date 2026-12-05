import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { InvoiceStatus, values } from '../../common/erp-enums';

export class RegisterQueryDto extends PaginationQueryDto {
  /** Từ ngày hoá đơn (YYYY-MM-DD) */
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({ strict: true })
  from_date?: string;

  /** Đến ngày hoá đơn (YYYY-MM-DD), tính cả ngày đó */
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({ strict: true })
  to_date?: string;

  /** Khách hàng (Sales) / nhà cung cấp (Purchase) */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  party_id?: string;

  @ApiPropertyOptional({
    enum: values(InvoiceStatus),
    enumName: 'InvoiceStatus',
  })
  @IsOptional()
  @IsIn(values(InvoiceStatus))
  status?: string;

  /** Tìm theo số hoá đơn hoặc tên đối tác */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class RegisterRowView {
  id!: string;
  /** @example SINV-0001 */
  name!: string;
  posting_date!: Date;
  due_date!: Date | null;
  party_id!: string;
  /** @example Công ty TNHH An Phát */
  party_name!: string;
  /** @example "900000" */
  grand_total!: string;
  outstanding_amount!: string;
  /** grand_total − outstanding_amount */
  paid_amount!: string;
  @ApiProperty({ enum: values(InvoiceStatus), enumName: 'InvoiceStatus' })
  status!: string;
  item_count!: number;
}

export class RegisterTotalsView {
  invoice_count!: number;
  grand_total!: string;
  paid_amount!: string;
  outstanding_amount!: string;
}

export class IntegrityIssueView {
  /** @example Bin = Σ sổ kho */
  check!: string;
  /** Chứng từ / dòng lệch @example BUT-XANH @ Kho chính */
  ref!: string;
  /** Giá trị tính lại từ chứng từ gốc @example "15" */
  expected!: string;
  /** Giá trị đang lưu @example "14" */
  actual!: string;
}

export class IntegrityReportView {
  checked_at!: Date;
  /** true = mọi số khớp */
  ok!: boolean;
  checks!: string[];
  @ApiProperty({ type: [IntegrityIssueView] })
  issues!: IntegrityIssueView[];
}

export class RegisterPageView {
  @ApiProperty({ type: [RegisterRowView] })
  data!: RegisterRowView[];
  total!: number;
  page!: number;
  page_size!: number;
  /** Tổng trên toàn bộ kết quả lọc (không chỉ trang này) */
  totals!: RegisterTotalsView;
}

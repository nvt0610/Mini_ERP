import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { InvoiceDoctype, PaymentType, values } from '../../common/erp-enums';
import { IsMoney, trim } from '../../common/validation/decimal';

/**
 * Phiếu thu/chi cho 1 hoá đơn. payment_type, party_type, party_id **không** nhận từ client —
 * suy ra từ hoá đơn (Sales Invoice → Receive/Customer, Purchase Invoice → Pay/Supplier)
 * để không thể lệch nhau.
 */
export class PaymentEntryDto {
  @ApiProperty({ enum: values(InvoiceDoctype), enumName: 'InvoiceDoctype' })
  @IsIn(values(InvoiceDoctype))
  reference_doctype!: InvoiceDoctype;

  /** id hoá đơn (đã submit) */
  @IsUUID()
  reference_id!: string;

  /** Phương thức thanh toán (Cash, Bank Transfer...) */
  @IsUUID()
  mode_of_payment_id!: string;

  /**
   * Số tiền (> 0, ≤ còn nợ). Bỏ trống = trả hết phần còn nợ.
   * @example "500000"
   */
  @IsOptional()
  @IsMoney()
  paid_amount?: string;

  /**
   * Số tham chiếu (mã giao dịch ngân hàng, số biên lai...)
   * @example "FT26331123456"
   */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(140)
  reference_no?: string;
}

export class PaymentListQueryDto extends PaginationQueryDto {
  /** Tìm theo số phiếu (PE-...) hoặc số tham chiếu */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: values(PaymentType), enumName: 'PaymentType' })
  @IsOptional()
  @IsIn(values(PaymentType))
  payment_type?: PaymentType;

  /** Các phiếu của một hoá đơn */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  reference_id?: string;

  /** Khách hàng / nhà cung cấp */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  party_id?: string;

  @ApiPropertyOptional({
    enum: [0, 1, 2],
    description: '0 Draft · 1 Submitted · 2 Cancelled',
  })
  @IsOptional()
  @Type(() => Number)
  @IsIn([0, 1, 2])
  docstatus?: number;
}

export class AgingQueryDto {
  /** Chỉ một khách hàng / nhà cung cấp */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  party_id?: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { DocListQueryDto } from '../../common/dto/doc-list-query.dto';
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

/** `q` (kế thừa) tìm theo số phiếu (PE-...) hoặc số tham chiếu. */
export class PaymentListQueryDto extends DocListQueryDto {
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
}

export class AgingQueryDto {
  /** Chỉ một khách hàng / nhà cung cấp */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  party_id?: string;
}

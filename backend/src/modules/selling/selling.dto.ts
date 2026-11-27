import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { IsMoney, IsQty } from '../../common/validation/decimal';

class LineBase {
  @IsUUID()
  item_id!: string;

  /**
   * Số lượng (> 0)
   * @example "10"
   */
  @IsQty()
  qty!: string;

  /**
   * Đơn giá; bỏ trống = giá bán chuẩn của item (hoặc giá dòng nguồn khi tạo từ chứng từ trước)
   * @example "12000"
   */
  @IsOptional()
  @IsMoney()
  rate?: string;
}

export class SalesOrderItemDto extends LineBase {
  /** Kho dự kiến xuất hàng */
  @IsUUID()
  warehouse_id!: string;
}

export class DeliveryNoteItemDto extends LineBase {
  /** Kho xuất */
  @IsUUID()
  warehouse_id!: string;

  /** Dòng SO nguồn (bỏ trống nếu giao không theo SO) */
  @IsOptional()
  @IsUUID()
  sales_order_item_id?: string;
}

export class SalesInvoiceItemDto extends LineBase {
  /** Dòng DN nguồn (bỏ trống nếu hoá đơn không qua phiếu giao) */
  @IsOptional()
  @IsUUID()
  delivery_note_item_id?: string;
}

const lines = <T>(cls: new () => T) => [
  IsArray(),
  ArrayNotEmpty(),
  ArrayMaxSize(500),
  ValidateNested({ each: true }),
  Type(() => cls),
];
const apply =
  (decorators: PropertyDecorator[]): PropertyDecorator =>
  (target, key) =>
    decorators.forEach((d) => d(target, key));

export class SalesOrderDto {
  @IsUUID()
  customer_id!: string;

  /**
   * Ngày dự kiến giao hàng (YYYY-MM-DD)
   * @example "2026-12-15"
   */
  @IsOptional()
  @IsDateString({ strict: true })
  delivery_date?: string;

  @ApiProperty({ type: [SalesOrderItemDto] })
  @apply(lines(SalesOrderItemDto))
  items!: SalesOrderItemDto[];
}

export class DeliveryNoteDto {
  @IsUUID()
  customer_id!: string;

  @ApiProperty({ type: [DeliveryNoteItemDto] })
  @apply(lines(DeliveryNoteItemDto))
  items!: DeliveryNoteItemDto[];
}

export class SalesInvoiceDto {
  @IsUUID()
  customer_id!: string;

  /**
   * Hạn thanh toán (YYYY-MM-DD); quá hạn mà còn nợ → Overdue
   * @example "2026-12-31"
   */
  @IsOptional()
  @IsDateString({ strict: true })
  due_date?: string;

  @ApiProperty({ type: [SalesInvoiceItemDto] })
  @apply(lines(SalesInvoiceItemDto))
  items!: SalesInvoiceItemDto[];
}

export class SalesReturnItemDto {
  /** Dòng DN gốc */
  @IsUUID()
  return_against_item_id!: string;

  /**
   * Số lượng trả (số dương; lưu thành số âm trên phiếu trả)
   * @example "2"
   */
  @IsQty()
  qty!: string;
}

export class MakeSalesReturnDto {
  /** Bỏ trống = trả toàn bộ phần còn lại của DN gốc */
  @ApiPropertyOptional({ type: [SalesReturnItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => SalesReturnItemDto)
  items?: SalesReturnItemDto[];
}

export class SellingListQueryDto extends PaginationQueryDto {
  /** Tìm theo số chứng từ */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customer_id?: string;

  @ApiPropertyOptional({
    enum: [0, 1, 2],
    description: '0 Draft · 1 Submitted · 2 Cancelled',
  })
  @IsOptional()
  @Type(() => Number)
  @IsIn([0, 1, 2])
  docstatus?: number;

  /** Lọc theo status (chữ ERPNext, vd. "To Bill") */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  status?: string;

  /** Chỉ Delivery Note: true = phiếu trả hàng */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  is_return?: boolean;
}

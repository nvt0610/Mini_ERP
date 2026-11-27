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
   * Đơn giá; bỏ trống = giá mua chuẩn của item (hoặc giá dòng nguồn khi tạo từ chứng từ trước)
   * @example "12000"
   */
  @IsOptional()
  @IsMoney()
  rate?: string;
}

export class PurchaseOrderItemDto extends LineBase {
  /** Kho dự kiến nhận hàng */
  @IsUUID()
  warehouse_id!: string;
}

export class PurchaseReceiptItemDto extends LineBase {
  /** Kho nhập */
  @IsUUID()
  warehouse_id!: string;

  /** Dòng PO nguồn (bỏ trống nếu nhập không theo PO) */
  @IsOptional()
  @IsUUID()
  purchase_order_item_id?: string;
}

export class PurchaseInvoiceItemDto extends LineBase {
  /** Dòng PR nguồn (bỏ trống nếu hoá đơn không qua phiếu nhập) */
  @IsOptional()
  @IsUUID()
  purchase_receipt_item_id?: string;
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

export class PurchaseOrderDto {
  @IsUUID()
  supplier_id!: string;

  /**
   * Ngày dự kiến nhận hàng (YYYY-MM-DD)
   * @example "2026-12-15"
   */
  @IsOptional()
  @IsDateString({ strict: true })
  schedule_date?: string;

  @ApiProperty({ type: [PurchaseOrderItemDto] })
  @apply(lines(PurchaseOrderItemDto))
  items!: PurchaseOrderItemDto[];
}

export class PurchaseReceiptDto {
  @IsUUID()
  supplier_id!: string;

  @ApiProperty({ type: [PurchaseReceiptItemDto] })
  @apply(lines(PurchaseReceiptItemDto))
  items!: PurchaseReceiptItemDto[];
}

export class PurchaseInvoiceDto {
  @IsUUID()
  supplier_id!: string;

  /**
   * Hạn thanh toán (YYYY-MM-DD); quá hạn mà còn nợ → Overdue
   * @example "2026-12-31"
   */
  @IsOptional()
  @IsDateString({ strict: true })
  due_date?: string;

  @ApiProperty({ type: [PurchaseInvoiceItemDto] })
  @apply(lines(PurchaseInvoiceItemDto))
  items!: PurchaseInvoiceItemDto[];
}

export class ReturnItemDto {
  /** Dòng PR gốc */
  @IsUUID()
  return_against_item_id!: string;

  /**
   * Số lượng trả (số dương; lưu thành số âm trên phiếu trả)
   * @example "2"
   */
  @IsQty()
  qty!: string;
}

export class MakeReturnDto {
  /** Bỏ trống = trả toàn bộ phần còn lại của PR gốc */
  @ApiPropertyOptional({ type: [ReturnItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items?: ReturnItemDto[];
}

export class BuyingListQueryDto extends PaginationQueryDto {
  /** Tìm theo số chứng từ */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplier_id?: string;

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

  /** Chỉ Purchase Receipt: true = phiếu trả hàng */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  is_return?: boolean;
}

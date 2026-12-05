import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import {
  BoolFilter,
  DocListQueryDto,
  StatusFilter,
} from '../../common/dto/doc-list-query.dto';
import {
  InvoiceStatus,
  SalesOrderStatus,
  StockDocStatus,
  values,
} from '../../common/erp-enums';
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

class SellingListBase extends DocListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customer_id?: string;
}

export class SalesOrderListQueryDto extends SellingListBase {
  @StatusFilter(values(SalesOrderStatus))
  status?: string[];
}

export class DeliveryNoteListQueryDto extends SellingListBase {
  @StatusFilter(values(StockDocStatus))
  status?: string[];

  @BoolFilter('true = chỉ phiếu khách trả hàng, false = chỉ phiếu xuất')
  is_return?: boolean;

  /** Phiếu xuất (và phiếu trả) có dòng lấy từ Sales Order này */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  sales_order_id?: string;
}

export class SalesInvoiceListQueryDto extends SellingListBase {
  @StatusFilter(values(InvoiceStatus))
  status?: string[];

  /** Hoá đơn có dòng lấy từ Sales Order này */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  sales_order_id?: string;

  /** Hoá đơn có dòng lấy từ Delivery Note này */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  delivery_note_id?: string;

  @BoolFilter('true = chỉ hoá đơn đã submit còn nợ (outstanding_amount > 0)')
  outstanding?: boolean;
}

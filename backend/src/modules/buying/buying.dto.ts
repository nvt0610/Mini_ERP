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
  PurchaseOrderStatus,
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

class BuyingListBase extends DocListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplier_id?: string;
}

export class PurchaseOrderListQueryDto extends BuyingListBase {
  @StatusFilter(values(PurchaseOrderStatus))
  status?: string[];
}

export class PurchaseReceiptListQueryDto extends BuyingListBase {
  @StatusFilter(values(StockDocStatus))
  status?: string[];

  @BoolFilter('true = chỉ phiếu trả hàng, false = chỉ phiếu nhập')
  is_return?: boolean;

  /** Phiếu nhập (và phiếu trả) có dòng lấy từ Purchase Order này */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  purchase_order_id?: string;
}

export class PurchaseInvoiceListQueryDto extends BuyingListBase {
  @StatusFilter(values(InvoiceStatus))
  status?: string[];

  /** Hoá đơn có dòng lấy từ Purchase Order này */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  purchase_order_id?: string;

  /** Hoá đơn có dòng lấy từ Purchase Receipt này */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  purchase_receipt_id?: string;

  @BoolFilter('true = chỉ hoá đơn đã submit còn nợ (outstanding_amount > 0)')
  outstanding?: boolean;
}

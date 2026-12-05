import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { DocListQueryDto } from '../../../common/dto/doc-list-query.dto';
import { StockEntryType, values } from '../../../common/erp-enums';
import { IsDecimalString, IsQty } from '../../../common/validation/decimal';

export class StockEntryItemDto {
  @IsUUID()
  item_id!: string;

  /** Kho xuất — bắt buộc với Material Issue, Material Transfer */
  @IsOptional()
  @IsUUID()
  s_warehouse_id?: string;

  /** Kho nhập — bắt buộc với Material Receipt, Material Transfer */
  @IsOptional()
  @IsUUID()
  t_warehouse_id?: string;

  /**
   * Số lượng (> 0)
   * @example "10"
   */
  @IsQty()
  qty!: string;

  /**
   * Giá nhập — chỉ dùng cho Material Receipt; bỏ trống = giá mua chuẩn của item.
   * Xuất/chuyển kho luôn tính theo giá bình quân lúc submit.
   * @example "12000"
   */
  @IsOptional()
  @IsDecimalString(6)
  basic_rate?: string;
}

/** Dùng cho cả tạo mới và sửa Draft (PUT thay toàn bộ). */
export class StockEntryDto {
  @ApiProperty({
    enum: values(StockEntryType),
    enumName: 'StockEntryType',
    description:
      'Material Receipt: nhập (tồn đầu kỳ, nhập khác) · Material Issue: xuất (huỷ, dùng nội bộ) · Material Transfer: chuyển kho',
  })
  @IsIn(values(StockEntryType))
  stock_entry_type!: StockEntryType;

  @ApiProperty({ type: [StockEntryItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StockEntryItemDto)
  items!: StockEntryItemDto[];
}

export class StockEntryListQueryDto extends DocListQueryDto {
  @ApiPropertyOptional({
    enum: values(StockEntryType),
    enumName: 'StockEntryType',
  })
  @IsOptional()
  @IsIn(values(StockEntryType))
  stock_entry_type?: StockEntryType;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StockEntryType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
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
    enum: StockEntryType,
    enumName: 'StockEntryType',
    description:
      'MATERIAL_RECEIPT: nhập (tồn đầu kỳ, nhập khác) · MATERIAL_ISSUE: xuất (huỷ, dùng nội bộ) · MATERIAL_TRANSFER: chuyển kho',
  })
  @IsEnum(StockEntryType)
  stock_entry_type!: StockEntryType;

  /**
   * Ngày chứng từ (YYYY-MM-DD), mặc định hôm nay
   * @example "2026-11-27"
   */
  @IsOptional()
  @IsDateString({ strict: true })
  posting_date?: string;

  @ApiProperty({ type: [StockEntryItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StockEntryItemDto)
  items!: StockEntryItemDto[];
}

export class StockEntryListQueryDto extends PaginationQueryDto {
  /** Tìm theo số chứng từ (STE-...) */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    enum: [0, 1, 2],
    description: '0 Draft · 1 Submitted · 2 Cancelled',
  })
  @IsOptional()
  @Type(() => Number)
  @IsIn([0, 1, 2])
  docstatus?: number;

  @ApiPropertyOptional({ enum: StockEntryType, enumName: 'StockEntryType' })
  @IsOptional()
  @IsEnum(StockEntryType)
  stock_entry_type?: StockEntryType;
}

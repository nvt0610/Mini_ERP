import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto';
import { IsMoney, IsQty, trim } from '../../../common/validation/decimal';

export class CreateItemDto {
  /**
   * Mã hàng, không trùng, không đổi được sau khi tạo
   * @example SP-0001
   */
  @Transform(trim)
  @Matches(/^[A-Za-z0-9._\-/]{1,140}$/, {
    message: 'item_code chỉ gồm chữ, số và . _ - /',
  })
  item_code!: string;

  /** @example Bút bi xanh */
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  item_name!: string;

  @IsUUID()
  item_group_id!: string;

  @IsUUID()
  uom_id!: string;

  /** false = dịch vụ / hàng không quản lý tồn (không ghi sổ kho). Mặc định true */
  @IsOptional()
  @IsBoolean()
  is_stock_item?: boolean;

  /**
   * Tồn tối thiểu — dưới mức này hệ thống báo STOCK_LOW
   * @example "10"
   */
  @IsOptional()
  @IsQty()
  min_qty?: string;

  /**
   * Giá mua chuẩn
   * @example "12000"
   */
  @IsOptional()
  @IsMoney()
  standard_buying_rate?: string;

  /**
   * Giá bán chuẩn
   * @example "15000"
   */
  @IsOptional()
  @IsMoney()
  standard_selling_rate?: string;
}

/** item_code không sửa được. */
export class UpdateItemDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  item_name?: string;

  @IsOptional()
  @IsUUID()
  item_group_id?: string;

  /** Không đổi được khi item đã phát sinh sổ kho */
  @IsOptional()
  @IsUUID()
  uom_id?: string;

  /** Không đổi được khi item đã phát sinh sổ kho */
  @IsOptional()
  @IsBoolean()
  is_stock_item?: boolean;

  @IsOptional()
  @IsQty()
  min_qty?: string;

  @IsOptional()
  @IsMoney()
  standard_buying_rate?: string;

  @IsOptional()
  @IsMoney()
  standard_selling_rate?: string;

  /** true = ngừng dùng (không chọn được khi lập chứng từ mới) */
  @IsOptional()
  @IsBoolean()
  disabled?: boolean;
}

export class ItemListQueryDto extends ListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  item_group_id?: string;
}

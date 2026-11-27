import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';

const toBool = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

/** Phân trang + tìm kiếm + lọc disabled cho danh sách master data. */
export class ListQueryDto extends PaginationQueryDto {
  /** Tìm theo tên/mã (không phân biệt hoa thường) */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  /** Lọc theo trạng thái disabled; bỏ trống = tất cả */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  disabled?: boolean;
}

export function pageArgs(q: PaginationQueryDto): {
  skip: number;
  take: number;
} {
  return { skip: (q.page - 1) * q.page_size, take: q.page_size };
}

export const contains = (q: string) => ({
  contains: q.trim(),
  mode: 'insensitive' as const,
});

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class NotificationListQueryDto extends PaginationQueryDto {
  /** false = chỉ chưa đọc */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  is_read?: boolean;

  @ApiPropertyOptional({ enum: NotificationKind, enumName: 'NotificationKind' })
  @IsOptional()
  @IsEnum(NotificationKind)
  kind?: NotificationKind;
}

export class NotificationView {
  id!: string;
  user_id!: string;
  @ApiProperty({ enum: NotificationKind, enumName: 'NotificationKind' })
  kind!: NotificationKind;
  /** @example Tồn thấp: SP-0001 tại Kho chính còn 3 (tối thiểu 10) */
  title!: string;
  /** Loại đối tượng liên quan @example Bin */
  ref_doctype!: string | null;
  ref_id!: string | null;
  is_read!: boolean;
  created_at!: Date;
}

export class NotificationPageView {
  @ApiProperty({ type: [NotificationView] })
  data!: NotificationView[];
  total!: number;
  page!: number;
  page_size!: number;
  /** Tổng chưa đọc (để hiện badge) */
  unread_count!: number;
}

export class MarkAllReadView {
  updated!: number;
}

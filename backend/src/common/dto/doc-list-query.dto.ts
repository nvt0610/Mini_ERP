import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { contains } from './list-query.dto';
import { PaginationQueryDto } from './pagination-query.dto';

/** `?status=A` → ['A'], `?status=A&status=B` → ['A','B'], `?status=A,B` → ['A','B']. */
export const toStringArray = ({ value }: { value: unknown }): unknown => {
  if (value === undefined || value === null || value === '') return undefined;
  const list: unknown[] = Array.isArray(value) ? (value as unknown[]) : [value];
  return list
    .flatMap((v): unknown[] => (typeof v === 'string' ? v.split(',') : [v]))
    .map((v): unknown => (typeof v === 'string' ? v.trim() : v))
    .filter((v) => v !== '');
};

export const toBool = ({ value }: { value: unknown }): unknown =>
  value === 'true' ? true : value === 'false' ? false : value;

/**
 * Filter chung cho danh sách chứng từ: số chứng từ, docstatus, khoảng ngày chứng từ.
 * `status` khai báo ở lớp con vì mỗi nhóm chứng từ có tập giá trị riêng.
 */
export class DocListQueryDto extends PaginationQueryDto {
  /** Tìm theo số chứng từ */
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

  /** Từ ngày chứng từ (posting_date, YYYY-MM-DD) */
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString({ strict: true })
  from_date?: string;

  /** Đến ngày chứng từ (YYYY-MM-DD), tính cả ngày đó */
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString({ strict: true })
  to_date?: string;
}

/** Khai báo `status` nhận một hoặc nhiều giá trị trong `allowed`. */
export function StatusFilter(allowed: readonly string[]): PropertyDecorator {
  return (target: object, key: string | symbol) => {
    ApiPropertyOptional({
      type: [String],
      enum: [...allowed],
      description:
        'Một hoặc nhiều status (chữ ERPNext): `?status=Unpaid&status=Overdue` hoặc `?status=Unpaid,Overdue`',
    })(target, key);
    IsOptional()(target, key);
    Transform(toStringArray)(target, key);
    ArrayMaxSize(allowed.length)(target, key);
    IsIn([...allowed], { each: true })(target, key);
  };
}

/** Khai báo filter boolean dạng query string (`true` / `false`). */
export function BoolFilter(description: string): PropertyDecorator {
  return (target: object, key: string | symbol) => {
    ApiPropertyOptional({ description })(target, key);
    IsOptional()(target, key);
    Transform(toBool)(target, key);
    IsBoolean()(target, key);
  };
}

/** Lọc posting_date (cột @db.Date = 00:00 UTC của ngày nghiệp vụ) theo from_date/to_date. */
export function postingDateWhere(q: { from_date?: string; to_date?: string }): {
  posting_date?: { gte?: Date; lte?: Date };
} {
  if (!q.from_date && !q.to_date) return {};
  return {
    posting_date: {
      ...(q.from_date ? { gte: new Date(`${q.from_date}T00:00:00Z`) } : {}),
      ...(q.to_date ? { lte: new Date(`${q.to_date}T00:00:00Z`) } : {}),
    },
  };
}

/** Điều kiện where chung (Prisma) cho các bảng chứng từ có name, docstatus, posting_date, status. */
export function docWhere(q: DocListQueryDto & { status?: string[] }): {
  name?: ReturnType<typeof contains>;
  docstatus?: number;
  status?: { in: string[] };
  posting_date?: { gte?: Date; lte?: Date };
} {
  return {
    ...(q.q ? { name: contains(q.q) } : {}),
    ...(q.docstatus !== undefined ? { docstatus: q.docstatus } : {}),
    ...(q.status?.length ? { status: { in: q.status } } : {}),
    ...postingDateWhere(q),
  };
}

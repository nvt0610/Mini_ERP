import { Type } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Paginated } from './pagination-query.dto';

export class ErrorResponse {
  /** @example 409 */
  statusCode!: number;

  /** @example Kho đã tồn tại (trùng tên/mã) */
  message!: string | string[];
}

/** Trường audit có ở mọi bảng. */
export class AuditView {
  created_at!: Date;
  updated_at!: Date;
  /** id user tạo (null = hệ thống/seed) */
  created_by!: string | null;
  updated_by!: string | null;
}

const pageCache = new Map<Type<unknown>, Type<Paginated<unknown>>>();

/** Sinh class `<Tên>Page` { data, total, page, page_size } cho Swagger. */
export function PageOf<T>(item: Type<T>): Type<Paginated<T>> {
  const cached = pageCache.get(item);
  if (cached) return cached as Type<Paginated<T>>;

  class Page {
    @ApiProperty({ type: [item] })
    data!: T[];

    @ApiProperty({ example: 42 })
    total!: number;

    @ApiProperty({ example: 1 })
    page!: number;

    @ApiProperty({ example: 20 })
    page_size!: number;
  }
  Object.defineProperty(Page, 'name', { value: `${item.name}Page` });
  pageCache.set(item, Page);
  return Page;
}

import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

/**
 * Số thập phân không âm, nhận number hoặc string, lưu dạng string để không mất chính xác.
 * Tiền: scale 2 — qty: scale 3 (docs/MiniERP_Schema.md "Kiểu số").
 */
export function IsDecimalString(scale: number) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'number' ? String(value) : value,
    ),
    Matches(new RegExp(`^\\d{1,15}(\\.\\d{1,${scale}})?$`), {
      message: `$property phải là số không âm, tối đa ${scale} chữ số thập phân`,
    }),
  );
}

export const IsMoney = () => IsDecimalString(2);
export const IsQty = () => IsDecimalString(3);

export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

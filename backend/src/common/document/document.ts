import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Vòng đời chứng từ (skill erp-document-lifecycle). */
export const DocStatus = {
  DRAFT: 0,
  SUBMITTED: 1,
  CANCELLED: 2,
} as const;
export type DocStatus = (typeof DocStatus)[keyof typeof DocStatus];

/** Prefix naming series theo docs/MiniERP_Overview.md mục 5.2. */
export type NamingPrefix =
  'PO-' | 'PR-' | 'PINV-' | 'SO-' | 'DN-' | 'SINV-' | 'PE-' | 'STE-';

/** Bảng header chứng từ được phép lock (whitelist — tên bảng không lấy từ input). */
export type DocTable =
  | 'stock_entry'
  | 'purchase_order'
  | 'purchase_receipt'
  | 'purchase_invoice'
  | 'sales_order'
  | 'delivery_note'
  | 'sales_invoice'
  | 'payment_entry';

/**
 * Cấp số chứng từ tiếp theo (PO-0001...). Chạy trong transaction tạo chứng từ;
 * câu lệnh nguyên tử nên 2 request song song không bao giờ trùng số.
 */
export async function nextDocName(
  tx: Prisma.TransactionClient,
  prefix: NamingPrefix,
): Promise<string> {
  const [{ current }] = await tx.$queryRaw<{ current: number }[]>`
    INSERT INTO naming_series (prefix, current) VALUES (${prefix}, 1)
    ON CONFLICT (prefix) DO UPDATE SET current = naming_series.current + 1
    RETURNING current`;
  return `${prefix}${String(current).padStart(4, '0')}`;
}

/** Khoá dòng header (SELECT ... FOR UPDATE) và trả docstatus hiện tại. */
export async function lockDoc(
  tx: Prisma.TransactionClient,
  table: DocTable,
  id: string,
  label: string,
): Promise<DocStatus> {
  const rows = await tx.$queryRaw<{ docstatus: number }[]>`
    SELECT docstatus FROM ${Prisma.raw(`"${table}"`)}
    WHERE id = ${id}::uuid FOR UPDATE`;
  if (rows.length === 0) throw new NotFoundException(`Không tìm thấy ${label}`);
  return rows[0].docstatus as DocStatus;
}

export function assertDocStatus(
  actual: DocStatus,
  expected: DocStatus,
  action: string,
): void {
  if (actual === expected) return;
  const names = { 0: 'Draft', 1: 'Submitted', 2: 'Cancelled' } as const;
  throw new ConflictException(
    `Không thể ${action}: chứng từ đang ở trạng thái ${names[actual]}`,
  );
}

import { Item, Prisma, Warehouse } from '@prisma/client';

type Tx = Prisma.TransactionClient;

export interface MasterMaps {
  items: Map<string, Item>;
  warehouses: Map<string, Warehouse>;
}

/** Nạp item/kho được dùng trong các dòng chứng từ (1 query mỗi bảng). */
export async function loadMasters(
  tx: Tx,
  itemIds: (string | null | undefined)[],
  warehouseIds: (string | null | undefined)[],
): Promise<MasterMaps> {
  const ids = (xs: (string | null | undefined)[]) => [
    ...new Set(xs.filter((x): x is string => !!x)),
  ];
  const [items, warehouses] = await Promise.all([
    tx.item.findMany({ where: { id: { in: ids(itemIds) } } }),
    tx.warehouse.findMany({ where: { id: { in: ids(warehouseIds) } } }),
  ]);
  return {
    items: new Map(items.map((i) => [i.id, i])),
    warehouses: new Map(warehouses.map((w) => [w.id, w])),
  };
}

/** Lỗi master của một dòng: item/kho không tồn tại hoặc đã disable. */
export function lineMasterErrors(
  row: string,
  m: MasterMaps,
  itemId: string,
  warehouseId?: string | null,
): string[] {
  const errors: string[] = [];
  const item = m.items.get(itemId);
  if (!item) errors.push(`${row}: item không tồn tại`);
  else if (item.disabled)
    errors.push(`${row}: ${item.item_code} đã ngừng dùng`);
  if (warehouseId !== undefined) {
    const wh = warehouseId ? m.warehouses.get(warehouseId) : undefined;
    if (!wh) errors.push(`${row}: kho không tồn tại`);
    else if (wh.disabled) errors.push(`${row}: kho ${wh.name} đã ngừng dùng`);
  }
  return errors;
}

/** Gộp số lượng theo khoá (vd. nhiều dòng PR cùng trỏ 1 dòng PO). */
export function sumBy<T>(
  rows: T[],
  key: (r: T) => string | null | undefined,
  value: (r: T) => Prisma.Decimal,
): Map<string, Prisma.Decimal> {
  const out = new Map<string, Prisma.Decimal>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    out.set(k, (out.get(k) ?? new Prisma.Decimal(0)).plus(value(r)));
  }
  return out;
}

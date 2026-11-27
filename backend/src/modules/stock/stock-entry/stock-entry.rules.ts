import { StockEntryType } from '../../../common/erp-enums';

export interface WarehouseLine {
  s_warehouse_id?: string | null;
  t_warehouse_id?: string | null;
}

/**
 * Kho nguồn/đích theo loại Stock Entry (skill stock-ledger mục 4).
 * Trả câu báo lỗi, hoặc null nếu hợp lệ.
 */
export function checkWarehouses(
  type: StockEntryType,
  line: WarehouseLine,
): string | null {
  const s = line.s_warehouse_id ?? null;
  const t = line.t_warehouse_id ?? null;
  switch (type) {
    case StockEntryType.MATERIAL_RECEIPT:
      if (!t) return 'Material Receipt cần t_warehouse_id (kho nhập)';
      if (s) return 'Material Receipt không có s_warehouse_id';
      return null;
    case StockEntryType.MATERIAL_ISSUE:
      if (!s) return 'Material Issue cần s_warehouse_id (kho xuất)';
      if (t) return 'Material Issue không có t_warehouse_id';
      return null;
    case StockEntryType.MATERIAL_TRANSFER:
      if (!s || !t)
        return 'Material Transfer cần cả s_warehouse_id và t_warehouse_id';
      if (s === t) return 'Kho xuất và kho nhập phải khác nhau';
      return null;
  }
}

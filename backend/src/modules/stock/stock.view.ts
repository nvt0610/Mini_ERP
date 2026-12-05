import { ApiProperty } from '@nestjs/swagger';
import {
  StockEntryType,
  StockVoucherType,
  values,
} from '../../common/erp-enums';
import { AuditView } from '../../common/dto/response.dto';

/** Response cho Swagger. Số thập phân trả về dạng chuỗi. */

class ItemRefView {
  /** @example SP-0001 */
  item_code!: string;
  /** @example Bút bi xanh */
  item_name!: string;
}

class NameRefView {
  /** @example Kho chính */
  name!: string;
}

export class StockEntryItemView extends AuditView {
  id!: string;
  parent_id!: string;
  idx!: number;
  item_id!: string;
  item!: ItemRefView;
  s_warehouse_id!: string | null;
  s_warehouse!: NameRefView | null;
  t_warehouse_id!: string | null;
  t_warehouse!: NameRefView | null;
  /** @example "10" */
  qty!: string;
  /** Receipt: giá nhập. Issue/Transfer: giá vốn thực tế, điền khi submit. @example "12000" */
  basic_rate!: string;
}

export class StockEntryView extends AuditView {
  id!: string;
  /** @example STE-0001 */
  name!: string;
  @ApiProperty({ enum: values(StockEntryType), enumName: 'StockEntryType' })
  stock_entry_type!: StockEntryType;
  /** Ngày submit (theo giờ VN); Draft = ngày tạo/sửa gần nhất */
  posting_date!: Date;
  /** 0 Draft · 1 Submitted · 2 Cancelled */
  docstatus!: number;
  items!: StockEntryItemView[];
}

export class BinView {
  id!: string;
  item_id!: string;
  warehouse_id!: string;
  item!: ItemRefView;
  warehouse!: NameRefView;
  /** Tồn hiện tại @example "25" */
  actual_qty!: string;
  /** Giá vốn bình quân @example "12500" */
  valuation_rate!: string;
  /** Giá trị tồn @example "312500" */
  stock_value!: string;
  /** Mức tồn tối thiểu của item (0 = không theo dõi) @example "10" */
  min_qty!: string;
  /** true khi min_qty > 0 và tồn < min_qty */
  below_min_qty!: boolean;
  updated_at!: Date;
}

export class StockLedgerView {
  id!: string;
  item_id!: string;
  warehouse_id!: string;
  item!: ItemRefView;
  warehouse!: NameRefView;
  posting_datetime!: Date;
  /** + nhập / − xuất @example "-5" */
  actual_qty!: string;
  /** Tồn sau giao dịch @example "20" */
  qty_after_transaction!: string;
  incoming_rate!: string;
  valuation_rate!: string;
  stock_value_difference!: string;
  @ApiProperty({
    enum: values(StockVoucherType),
    enumName: 'StockVoucherType',
  })
  voucher_type!: StockVoucherType;
  voucher_id!: string;
  voucher_detail_id!: string;
}

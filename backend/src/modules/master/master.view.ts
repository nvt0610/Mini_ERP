import { AuditView } from '../../common/dto/response.dto';

/** Response cho Swagger. Số thập phân trả về dạng chuỗi để không mất chính xác. */

class NamedView extends AuditView {
  /** @example 3f2b8c1e-5a4d-4e7b-9c2a-1d6f0e8b7a90 */
  id!: string;
  name!: string;
}

export class ItemGroupView extends NamedView {}

export class UomView extends NamedView {}

export class ModeOfPaymentView extends NamedView {}

export class WarehouseView extends NamedView {
  disabled!: boolean;
}

class PartyView extends AuditView {
  id!: string;
  /** @example 0901234567 */
  phone!: string | null;
  /** @example lienhe@congty.vn */
  email!: string | null;
  disabled!: boolean;
}

export class CustomerView extends PartyView {
  /** @example Công ty TNHH ABC */
  customer_name!: string;
}

export class SupplierView extends PartyView {
  /** @example Nhà cung cấp XYZ */
  supplier_name!: string;
}

class RefView {
  id!: string;
  name!: string;
}

export class ItemView extends AuditView {
  id!: string;
  /** @example SP-0001 */
  item_code!: string;
  /** @example Bút bi xanh */
  item_name!: string;
  item_group_id!: string;
  uom_id!: string;
  item_group!: RefView;
  uom!: RefView;
  is_stock_item!: boolean;
  /** @example "10" */
  min_qty!: string;
  /** @example "12000" */
  standard_buying_rate!: string;
  /** @example "15000" */
  standard_selling_rate!: string;
  disabled!: boolean;
}

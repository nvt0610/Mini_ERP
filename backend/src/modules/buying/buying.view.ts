import { SourceLineRefView } from '../../common/document/connections.view';
import { ApiProperty } from '@nestjs/swagger';
import { AuditView } from '../../common/dto/response.dto';
import {
  InvoiceStatus,
  PurchaseOrderStatus,
  StockDocStatus,
  values,
} from '../../common/erp-enums';

/** Response cho Swagger. Số thập phân trả về dạng chuỗi. */

class ItemRef {
  /** @example SP-0001 */
  item_code!: string;
  /** @example Bút bi xanh */
  item_name!: string;
}
class NameRef {
  /** @example Kho chính */
  name!: string;
}
class SupplierRef {
  /** @example Nhà cung cấp XYZ */
  supplier_name!: string;
}

class LineView extends AuditView {
  id!: string;
  parent_id!: string;
  idx!: number;
  item_id!: string;
  item!: ItemRef;
  /** @example "10" */
  qty!: string;
  /** @example "12000" */
  rate!: string;
  /** qty × rate @example "120000" */
  amount!: string;
}

class DocView extends AuditView {
  id!: string;
  supplier_id!: string;
  supplier!: SupplierRef;
  posting_date!: Date;
  /** @example "120000" */
  grand_total!: string;
  /** 0 Draft · 1 Submitted · 2 Cancelled */
  docstatus!: number;
}

export class PurchaseOrderItemView extends LineView {
  warehouse_id!: string;
  warehouse!: NameRef;
  /** Số đã nhận RÒNG (trả hàng làm giảm) */
  received_qty!: string;
  billed_qty!: string;
  /** Tổng đã trả nhà cung cấp */
  returned_qty!: string;
}

export class PurchaseOrderView extends DocView {
  /** @example PO-0001 */
  name!: string;
  schedule_date!: Date | null;
  /** @example "50" */
  per_received!: string;
  per_billed!: string;
  @ApiProperty({
    enum: values(PurchaseOrderStatus),
    enumName: 'PurchaseOrderStatus',
  })
  status!: PurchaseOrderStatus;
  items!: PurchaseOrderItemView[];
}

export class PurchaseReceiptItemView extends LineView {
  warehouse_id!: string;
  warehouse!: NameRef;
  purchase_order_item_id!: string | null;
  /** Purchase Order nguồn của dòng (null nếu nhập trực tiếp) */
  purchase_order_item!: SourceLineRefView | null;
  /** Phiếu trả: dòng PR gốc */
  return_against_item_id!: string | null;
  returned_qty!: string;
  billed_qty!: string;
}

export class PurchaseReceiptView extends DocView {
  /** @example PR-0001 */
  name!: string;
  /** true = phiếu trả hàng (qty âm) */
  is_return!: boolean;
  /** Phiếu trả: id phiếu nhập gốc */
  return_against!: string | null;
  return_against_doc!: NameRef | null;
  per_billed!: string;
  per_returned!: string;
  @ApiProperty({ enum: values(StockDocStatus), enumName: 'StockDocStatus' })
  status!: StockDocStatus;
  items!: PurchaseReceiptItemView[];
}

export class PurchaseInvoiceItemView extends LineView {
  purchase_order_item_id!: string | null;
  purchase_receipt_item_id!: string | null;
  /** Purchase Order nguồn của dòng */
  purchase_order_item!: SourceLineRefView | null;
  /** Purchase Receipt nguồn của dòng */
  purchase_receipt_item!: SourceLineRefView | null;
}

export class PurchaseInvoiceView extends DocView {
  /** @example PINV-0001 */
  name!: string;
  due_date!: Date | null;
  /** Còn phải trả @example "120000" */
  outstanding_amount!: string;
  @ApiProperty({ enum: values(InvoiceStatus), enumName: 'InvoiceStatus' })
  status!: InvoiceStatus;
  items!: PurchaseInvoiceItemView[];
}

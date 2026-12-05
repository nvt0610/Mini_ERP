import { SourceLineRefView } from '../../common/document/connections.view';
import { ApiProperty } from '@nestjs/swagger';
import { AuditView } from '../../common/dto/response.dto';
import {
  InvoiceStatus,
  SalesOrderStatus,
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
class CustomerRef {
  /** @example Khách hàng XYZ */
  customer_name!: string;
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
  customer_id!: string;
  customer!: CustomerRef;
  posting_date!: Date;
  /** @example "120000" */
  grand_total!: string;
  /** 0 Draft · 1 Submitted · 2 Cancelled */
  docstatus!: number;
}

export class SalesOrderItemView extends LineView {
  warehouse_id!: string;
  warehouse!: NameRef;
  /** Số đã giao RÒNG (khách trả hàng làm giảm) */
  delivered_qty!: string;
  billed_qty!: string;
  /** Tổng đã trả khách hàng */
  returned_qty!: string;
}

export class SalesOrderView extends DocView {
  /** @example SO-0001 */
  name!: string;
  delivery_date!: Date | null;
  /** @example "50" */
  per_delivered!: string;
  per_billed!: string;
  @ApiProperty({
    enum: values(SalesOrderStatus),
    enumName: 'SalesOrderStatus',
  })
  status!: SalesOrderStatus;
  items!: SalesOrderItemView[];
}

export class DeliveryNoteItemView extends LineView {
  warehouse_id!: string;
  warehouse!: NameRef;
  sales_order_item_id!: string | null;
  /** Sales Order nguồn của dòng (null nếu xuất trực tiếp) */
  sales_order_item!: SourceLineRefView | null;
  /** Phiếu trả: dòng DN gốc */
  return_against_item_id!: string | null;
  returned_qty!: string;
  billed_qty!: string;
}

export class DeliveryNoteView extends DocView {
  /** @example DN-0001 */
  name!: string;
  /** true = phiếu trả hàng (qty âm) */
  is_return!: boolean;
  /** Phiếu trả: id phiếu giao gốc */
  return_against!: string | null;
  return_against_doc!: NameRef | null;
  per_billed!: string;
  per_returned!: string;
  @ApiProperty({ enum: values(StockDocStatus), enumName: 'StockDocStatus' })
  status!: StockDocStatus;
  items!: DeliveryNoteItemView[];
}

export class SalesInvoiceItemView extends LineView {
  sales_order_item_id!: string | null;
  delivery_note_item_id!: string | null;
  /** Sales Order nguồn của dòng */
  sales_order_item!: SourceLineRefView | null;
  /** Delivery Note nguồn của dòng */
  delivery_note_item!: SourceLineRefView | null;
}

export class SalesInvoiceView extends DocView {
  /** @example SINV-0001 */
  name!: string;
  due_date!: Date | null;
  /** Còn phải thu @example "120000" */
  outstanding_amount!: string;
  @ApiProperty({ enum: values(InvoiceStatus), enumName: 'InvoiceStatus' })
  status!: InvoiceStatus;
  items!: SalesInvoiceItemView[];
}

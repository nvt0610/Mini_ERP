import { ApiProperty } from '@nestjs/swagger';
import { AuditView } from '../../common/dto/response.dto';
import {
  InvoiceDoctype,
  PartyType,
  PaymentType,
  values,
} from '../../common/erp-enums';

/** Response cho Swagger. Số thập phân trả về dạng chuỗi. */

class ModeOfPaymentRef {
  /** @example Bank Transfer */
  name!: string;
}

export class PaymentEntryView extends AuditView {
  id!: string;
  /** @example PE-0001 */
  name!: string;
  posting_date!: Date;
  @ApiProperty({ enum: values(PaymentType), enumName: 'PaymentType' })
  payment_type!: PaymentType;
  @ApiProperty({ enum: values(PartyType), enumName: 'PartyType' })
  party_type!: PartyType;
  party_id!: string;
  /** Tên khách hàng / nhà cung cấp @example Công ty TNHH ABC */
  party_name!: string | null;
  @ApiProperty({ enum: values(InvoiceDoctype), enumName: 'InvoiceDoctype' })
  reference_doctype!: InvoiceDoctype;
  reference_id!: string;
  /** Số hoá đơn @example SINV-0001 */
  reference_name!: string | null;
  mode_of_payment_id!: string;
  mode_of_payment!: ModeOfPaymentRef;
  /** @example "500000" */
  paid_amount!: string;
  reference_no!: string | null;
  /** 0 Draft · 1 Submitted · 2 Cancelled */
  docstatus!: number;
}

class AgingTotalView {
  invoice_count!: number;
  /** Tổng còn nợ @example "1500000" */
  outstanding!: string;
  /** Nợ 0–30 ngày (gồm chưa tới hạn) */
  range_0_30!: string;
  range_31_60!: string;
  /** Nợ trên 60 ngày */
  range_61_plus!: string;
}

class AgingRowView extends AgingTotalView {
  party_id!: string;
  /** @example Công ty TNHH ABC */
  party_name!: string;
  /** Số ngày của hoá đơn nợ lâu nhất */
  oldest_age_days!: number;
}

export class AgingReportView {
  /** Ngày tính tuổi nợ (hôm nay theo giờ doanh nghiệp) */
  as_of!: Date;
  rows!: AgingRowView[];
  total!: AgingTotalView;
}

export class OverdueRefreshView {
  /** Số hoá đơn bán vừa chuyển sang Overdue */
  sales_invoices!: number;
  purchase_invoices!: number;
}

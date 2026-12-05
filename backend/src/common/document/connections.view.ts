import { ApiProperty } from '@nestjs/swagger';
import { applyDecorators } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { ErrorResponse } from '../dto/response.dto';

export const LinkDoctype = {
  PURCHASE_ORDER: 'Purchase Order',
  PURCHASE_RECEIPT: 'Purchase Receipt',
  PURCHASE_INVOICE: 'Purchase Invoice',
  SALES_ORDER: 'Sales Order',
  DELIVERY_NOTE: 'Delivery Note',
  SALES_INVOICE: 'Sales Invoice',
  PAYMENT_ENTRY: 'Payment Entry',
} as const;
export type LinkDoctype = (typeof LinkDoctype)[keyof typeof LinkDoctype];

/** Một chứng từ liên quan — đủ để FE hiện số + trạng thái và mở trang chi tiết. */
export class DocLinkView {
  @ApiProperty({ enum: Object.values(LinkDoctype), enumName: 'LinkDoctype' })
  doctype!: LinkDoctype;
  id!: string;
  /** @example PR-0001 */
  name!: string;
  /** 0 Draft · 1 Submitted · 2 Cancelled */
  docstatus!: number;
  /** Status chữ ERPNext; null với Payment Entry (không có status) */
  status!: string | null;
  /** Chỉ Purchase Receipt / Delivery Note: true = phiếu trả hàng */
  is_return?: boolean;
  /** Chỉ Payment Entry: Receive / Pay */
  payment_type?: string;
}

/**
 * Liên kết của một chứng từ (giống tab Connections của ERPNext).
 * Chỉ gồm chứng từ mà user có quyền xem; sắp theo thời điểm tạo.
 */
export class ConnectionsView {
  /** Chứng từ nguồn (vd. PR → PO; PINV → PR, PO; phiếu trả → phiếu gốc; PE → hoá đơn) */
  sources!: DocLinkView[];
  /** Chứng từ sau (vd. PO → PR, PINV; PR → PINV) */
  targets!: DocLinkView[];
  /** Phiếu trả hàng lập từ chứng từ này (PO/SO: mọi phiếu trả của các dòng) */
  returns!: DocLinkView[];
  /** Phiếu thu/chi của hoá đơn */
  payments!: DocLinkView[];
}

/** Chứng từ nguồn của một dòng (id + số), để FE hiện "từ PO-0001" trên dòng. */
export class SourceDocRefView {
  id!: string;
  /** @example PO-0001 */
  name!: string;
}

export class SourceLineRefView {
  parent!: SourceDocRefView;
}

export const ApiConnections = (label: string) =>
  applyDecorators(
    ApiOperation({
      summary: `Liên kết của ${label}: chứng từ nguồn, chứng từ sau, phiếu trả, phiếu thu/chi`,
    }),
    ApiOkResponse({ type: ConnectionsView }),
    ApiNotFoundResponse({ type: ErrorResponse }),
  );

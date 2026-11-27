import { Prisma } from '@prisma/client';
import { DocTable } from '../../common/document/document';
import { invoiceStatus } from '../../common/document/status';
import { InvoiceDoctype, PartyType, PaymentType } from '../../common/erp-enums';
import { businessToday } from '../../common/time';
import { RequestContext } from '../../common/context/request-context';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;

/** Hoá đơn bán / mua dưới một dạng chung cho Payment Entry. */
export interface InvoiceRef {
  doctype: InvoiceDoctype;
  id: string;
  name: string;
  docstatus: number;
  grand_total: Decimal;
  outstanding_amount: Decimal;
  due_date: Date | null;
  party_id: string;
}

/** Phía của hoá đơn: bảng, loại phiếu, loại đối tác. */
export const SIDE = {
  [InvoiceDoctype.SALES_INVOICE]: {
    table: 'sales_invoice' as DocTable,
    payment_type: PaymentType.RECEIVE,
    party_type: PartyType.CUSTOMER,
    label: 'Sales Invoice',
  },
  [InvoiceDoctype.PURCHASE_INVOICE]: {
    table: 'purchase_invoice' as DocTable,
    payment_type: PaymentType.PAY,
    party_type: PartyType.SUPPLIER,
    label: 'Purchase Invoice',
  },
} as const;

export async function loadInvoice(
  tx: Tx,
  doctype: InvoiceDoctype,
  id: string,
): Promise<InvoiceRef | null> {
  if (doctype === InvoiceDoctype.SALES_INVOICE) {
    const i = await tx.salesInvoice.findUnique({ where: { id } });
    return i && { doctype, ...i, party_id: i.customer_id };
  }
  const i = await tx.purchaseInvoice.findUnique({ where: { id } });
  return i && { doctype, ...i, party_id: i.supplier_id };
}

/** Ghi outstanding mới và tính lại status hoá đơn (Paid / Partly Paid / Unpaid / Overdue). */
export async function setOutstanding(
  tx: Tx,
  inv: InvoiceRef,
  outstanding: Decimal,
): Promise<void> {
  const data = {
    outstanding_amount: outstanding,
    status: invoiceStatus({
      grand_total: inv.grand_total,
      outstanding_amount: outstanding,
      due_date: inv.due_date,
      today: businessToday(),
    }),
    updated_by: RequestContext.userId,
  };
  if (inv.doctype === InvoiceDoctype.SALES_INVOICE) {
    await tx.salesInvoice.update({ where: { id: inv.id }, data });
  } else {
    await tx.purchaseInvoice.update({ where: { id: inv.id }, data });
  }
}

import { Prisma } from '@prisma/client';
import { RequestContext } from '../../common/context/request-context';
import {
  percent,
  salesOrderStatus,
  stockDocStatus,
} from '../../common/document/status';
import { SalesOrderStatus } from '../../common/erp-enums';

type Tx = Prisma.TransactionClient;

/** Tính lại per_delivered, per_billed, status của SO (giữ Closed nếu đang đóng). */
export async function recomputeSalesOrders(
  tx: Tx,
  ids: Iterable<string>,
): Promise<void> {
  for (const id of new Set(ids)) {
    const so = await tx.salesOrder.findUniqueOrThrow({
      where: { id },
      include: { items: true },
    });
    const per_delivered = percent(
      so.items.map((l) => ({ done: l.delivered_qty, qty: l.qty })),
    );
    const per_billed = percent(
      so.items.map((l) => ({ done: l.billed_qty, qty: l.qty })),
    );
    const status =
      so.status === SalesOrderStatus.CLOSED
        ? so.status
        : salesOrderStatus(per_delivered, per_billed);
    await tx.salesOrder.update({
      where: { id },
      data: {
        per_delivered,
        per_billed,
        status,
        updated_by: RequestContext.userId,
      },
    });
  }
}

/** Tính lại per_billed, per_returned, status của DN thường (không phải phiếu trả). */
export async function recomputeDeliveryNotes(
  tx: Tx,
  ids: Iterable<string>,
): Promise<void> {
  for (const id of new Set(ids)) {
    const dn = await tx.deliveryNote.findUniqueOrThrow({
      where: { id },
      include: { items: true },
    });
    if (dn.docstatus !== 1) continue;
    const per_billed = percent(
      dn.items.map((l) => ({ done: l.billed_qty, qty: l.qty })),
    );
    const per_returned = percent(
      dn.items.map((l) => ({ done: l.returned_qty, qty: l.qty })),
    );
    await tx.deliveryNote.update({
      where: { id },
      data: {
        per_billed,
        per_returned,
        status: stockDocStatus({
          is_return: dn.is_return,
          per_billed,
          per_returned,
        }),
        updated_by: RequestContext.userId,
      },
    });
  }
}

/** Kiểm tra khách tồn tại và còn dùng. */
export async function customerErrors(tx: Tx, id: string): Promise<string[]> {
  const s = await tx.customer.findUnique({ where: { id } });
  if (!s) return ['Khách hàng không tồn tại'];
  if (s.disabled) return [`Khách hàng ${s.customer_name} đã ngừng giao dịch`];
  return [];
}

const itemRef = { select: { item_code: true, item_name: true } } as const;
const whRef = { select: { name: true } } as const;
const customerRef = { select: { customer_name: true } } as const;

export const soInclude = {
  customer: customerRef,
  items: {
    orderBy: { idx: 'asc' },
    include: { item: itemRef, warehouse: whRef },
  },
} satisfies Prisma.SalesOrderInclude;

const sourceRef = {
  select: { parent: { select: { id: true, name: true } } },
} as const;

export const dnInclude = {
  customer: customerRef,
  return_against_doc: { select: { name: true } },
  items: {
    orderBy: { idx: 'asc' },
    include: { item: itemRef, warehouse: whRef, sales_order_item: sourceRef },
  },
} satisfies Prisma.DeliveryNoteInclude;

export const sinvInclude = {
  customer: customerRef,
  items: {
    orderBy: { idx: 'asc' },
    include: {
      item: itemRef,
      sales_order_item: sourceRef,
      delivery_note_item: sourceRef,
    },
  },
} satisfies Prisma.SalesInvoiceInclude;

export type SalesOrderRow = Prisma.SalesOrderGetPayload<{
  include: typeof soInclude;
}>;
export type DeliveryNoteRow = Prisma.DeliveryNoteGetPayload<{
  include: typeof dnInclude;
}>;
export type SalesInvoiceRow = Prisma.SalesInvoiceGetPayload<{
  include: typeof sinvInclude;
}>;

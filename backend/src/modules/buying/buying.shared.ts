import { Prisma } from '@prisma/client';
import { RequestContext } from '../../common/context/request-context';
import {
  percent,
  purchaseOrderStatus,
  stockDocStatus,
} from '../../common/document/status';
import { PurchaseOrderStatus } from '../../common/erp-enums';

type Tx = Prisma.TransactionClient;

/** Tính lại per_received, per_billed, status của PO (giữ Closed nếu đang đóng). */
export async function recomputePurchaseOrders(
  tx: Tx,
  ids: Iterable<string>,
): Promise<void> {
  for (const id of new Set(ids)) {
    const po = await tx.purchaseOrder.findUniqueOrThrow({
      where: { id },
      include: { items: true },
    });
    const per_received = percent(
      po.items.map((l) => ({ done: l.received_qty, qty: l.qty })),
    );
    const per_billed = percent(
      po.items.map((l) => ({ done: l.billed_qty, qty: l.qty })),
    );
    const status =
      po.status === PurchaseOrderStatus.CLOSED
        ? po.status
        : purchaseOrderStatus(per_received, per_billed);
    await tx.purchaseOrder.update({
      where: { id },
      data: {
        per_received,
        per_billed,
        status,
        updated_by: RequestContext.userId,
      },
    });
  }
}

/** Tính lại per_billed, per_returned, status của PR thường (không phải phiếu trả). */
export async function recomputePurchaseReceipts(
  tx: Tx,
  ids: Iterable<string>,
): Promise<void> {
  for (const id of new Set(ids)) {
    const pr = await tx.purchaseReceipt.findUniqueOrThrow({
      where: { id },
      include: { items: true },
    });
    if (pr.docstatus !== 1) continue;
    const per_billed = percent(
      pr.items.map((l) => ({ done: l.billed_qty, qty: l.qty })),
    );
    const per_returned = percent(
      pr.items.map((l) => ({ done: l.returned_qty, qty: l.qty })),
    );
    await tx.purchaseReceipt.update({
      where: { id },
      data: {
        per_billed,
        per_returned,
        status: stockDocStatus({
          is_return: pr.is_return,
          per_billed,
          per_returned,
        }),
        updated_by: RequestContext.userId,
      },
    });
  }
}

/** Kiểm tra NCC tồn tại và còn dùng. */
export async function supplierErrors(tx: Tx, id: string): Promise<string[]> {
  const s = await tx.supplier.findUnique({ where: { id } });
  if (!s) return ['Nhà cung cấp không tồn tại'];
  if (s.disabled) return [`Nhà cung cấp ${s.supplier_name} đã ngừng giao dịch`];
  return [];
}

const itemRef = { select: { item_code: true, item_name: true } } as const;
const whRef = { select: { name: true } } as const;
const supplierRef = { select: { supplier_name: true } } as const;

export const poInclude = {
  supplier: supplierRef,
  items: {
    orderBy: { idx: 'asc' },
    include: { item: itemRef, warehouse: whRef },
  },
} satisfies Prisma.PurchaseOrderInclude;

const sourceRef = {
  select: { parent: { select: { id: true, name: true } } },
} as const;

export const prInclude = {
  supplier: supplierRef,
  return_against_doc: { select: { name: true } },
  items: {
    orderBy: { idx: 'asc' },
    include: {
      item: itemRef,
      warehouse: whRef,
      purchase_order_item: sourceRef,
    },
  },
} satisfies Prisma.PurchaseReceiptInclude;

export const pinvInclude = {
  supplier: supplierRef,
  items: {
    orderBy: { idx: 'asc' },
    include: {
      item: itemRef,
      purchase_order_item: sourceRef,
      purchase_receipt_item: sourceRef,
    },
  },
} satisfies Prisma.PurchaseInvoiceInclude;

export type PurchaseOrderRow = Prisma.PurchaseOrderGetPayload<{
  include: typeof poInclude;
}>;
export type PurchaseReceiptRow = Prisma.PurchaseReceiptGetPayload<{
  include: typeof prInclude;
}>;
export type PurchaseInvoiceRow = Prisma.PurchaseInvoiceGetPayload<{
  include: typeof pinvInclude;
}>;

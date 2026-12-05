import { Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../auth/auth-user';
import { InvoiceDoctype, PaymentType } from '../erp-enums';
import { ConnectionsView, DocLinkView, LinkDoctype } from './connections.view';

/** Role được xem từng loại chứng từ (docs/MiniERP_Roles.md mục 4). ADMIN xem tất cả. */
const READ_ROLES: Record<Exclude<LinkDoctype, 'Payment Entry'>, Role[]> = {
  'Purchase Order': [Role.PURCHASE, Role.STOCK],
  'Purchase Receipt': [Role.PURCHASE, Role.STOCK],
  'Purchase Invoice': [Role.PURCHASE],
  'Sales Order': [Role.SALES, Role.STOCK],
  'Delivery Note': [Role.SALES, Role.STOCK],
  'Sales Invoice': [Role.SALES],
};

const docSel = {
  id: true,
  name: true,
  docstatus: true,
  status: true,
  created_at: true,
} as const;
const stockSel = { ...docSel, is_return: true } as const;
const peSel = {
  id: true,
  name: true,
  docstatus: true,
  payment_type: true,
  created_at: true,
} as const;
const byCreated = { created_at: 'asc' } as const;

type DocRow = {
  id: string;
  name: string;
  docstatus: number;
  status: string;
  created_at: Date;
  is_return?: boolean;
};
type PeRow = {
  id: string;
  name: string;
  docstatus: number;
  payment_type: string;
  created_at: Date;
};

const link = (doctype: LinkDoctype, r: DocRow): DocLinkView => ({
  doctype,
  id: r.id,
  name: r.name,
  docstatus: r.docstatus,
  status: r.status,
  ...(r.is_return !== undefined ? { is_return: r.is_return } : {}),
});

const peLink = (r: PeRow): DocLinkView => ({
  doctype: LinkDoctype.PAYMENT_ENTRY,
  id: r.id,
  name: r.name,
  docstatus: r.docstatus,
  status: null,
  payment_type: r.payment_type,
});

/** Bỏ trùng theo id, giữ thứ tự xuất hiện. */
function uniq(rows: (DocRow | null | undefined)[]): DocRow[] {
  const seen = new Map<string, DocRow>();
  for (const r of rows) if (r && !seen.has(r.id)) seen.set(r.id, r);
  return [...seen.values()].sort(
    (a, b) => a.created_at.getTime() - b.created_at.getTime(),
  );
}

/**
 * Liên kết giữa các chứng từ, suy từ link theo dòng (`*_item_id`), `return_against`
 * và `reference_id` của phiếu thu/chi. Chỉ đọc; lọc theo quyền xem của user.
 */
@Injectable()
export class DocumentConnectionsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Buying ----------

  async purchaseOrder(id: string, user: AuthUser): Promise<ConnectionsView> {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!po) throw new NotFoundException('Không tìm thấy Purchase Order');
    const fromPo = {
      items: { some: { purchase_order_item: { parent_id: id } } },
    };
    const [prs, pinvs] = await Promise.all([
      this.prisma.purchaseReceipt.findMany({
        where: fromPo,
        select: stockSel,
        orderBy: byCreated,
      }),
      this.prisma.purchaseInvoice.findMany({
        where: fromPo,
        select: docSel,
        orderBy: byCreated,
      }),
    ]);
    return this.filter(user, {
      sources: [],
      targets: [
        ...prs
          .filter((r) => !r.is_return)
          .map((r) => link(LinkDoctype.PURCHASE_RECEIPT, r)),
        ...pinvs.map((r) => link(LinkDoctype.PURCHASE_INVOICE, r)),
      ],
      returns: prs
        .filter((r) => r.is_return)
        .map((r) => link(LinkDoctype.PURCHASE_RECEIPT, r)),
      payments: [],
    });
  }

  async purchaseReceipt(id: string, user: AuthUser): Promise<ConnectionsView> {
    const pr = await this.prisma.purchaseReceipt.findUnique({
      where: { id },
      select: {
        is_return: true,
        return_against_doc: { select: stockSel },
        items: {
          select: {
            purchase_order_item: { select: { parent: { select: docSel } } },
          },
        },
      },
    });
    if (!pr) throw new NotFoundException('Không tìm thấy Purchase Receipt');
    const [pinvs, returns] = await Promise.all([
      this.prisma.purchaseInvoice.findMany({
        where: {
          items: { some: { purchase_receipt_item: { parent_id: id } } },
        },
        select: docSel,
        orderBy: byCreated,
      }),
      this.prisma.purchaseReceipt.findMany({
        where: { return_against: id },
        select: stockSel,
        orderBy: byCreated,
      }),
    ]);
    const pos = uniq(pr.items.map((l) => l.purchase_order_item?.parent));
    return this.filter(user, {
      sources: [
        ...(pr.return_against_doc
          ? [link(LinkDoctype.PURCHASE_RECEIPT, pr.return_against_doc)]
          : []),
        ...pos.map((r) => link(LinkDoctype.PURCHASE_ORDER, r)),
      ],
      targets: pinvs.map((r) => link(LinkDoctype.PURCHASE_INVOICE, r)),
      returns: returns.map((r) => link(LinkDoctype.PURCHASE_RECEIPT, r)),
      payments: [],
    });
  }

  async purchaseInvoice(id: string, user: AuthUser): Promise<ConnectionsView> {
    const inv = await this.prisma.purchaseInvoice.findUnique({
      where: { id },
      select: {
        items: {
          select: {
            purchase_order_item: { select: { parent: { select: docSel } } },
            purchase_receipt_item: {
              select: { parent: { select: stockSel } },
            },
          },
        },
      },
    });
    if (!inv) throw new NotFoundException('Không tìm thấy Purchase Invoice');
    const prs = uniq(inv.items.map((l) => l.purchase_receipt_item?.parent));
    const pos = uniq(inv.items.map((l) => l.purchase_order_item?.parent));
    return this.filter(user, {
      sources: [
        ...pos.map((r) => link(LinkDoctype.PURCHASE_ORDER, r)),
        ...prs.map((r) => link(LinkDoctype.PURCHASE_RECEIPT, r)),
      ],
      targets: [],
      returns: [],
      payments: await this.payments(InvoiceDoctype.PURCHASE_INVOICE, id),
    });
  }

  // ---------- Selling ----------

  async salesOrder(id: string, user: AuthUser): Promise<ConnectionsView> {
    const so = await this.prisma.salesOrder.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!so) throw new NotFoundException('Không tìm thấy Sales Order');
    const fromSo = { items: { some: { sales_order_item: { parent_id: id } } } };
    const [dns, sinvs] = await Promise.all([
      this.prisma.deliveryNote.findMany({
        where: fromSo,
        select: stockSel,
        orderBy: byCreated,
      }),
      this.prisma.salesInvoice.findMany({
        where: fromSo,
        select: docSel,
        orderBy: byCreated,
      }),
    ]);
    return this.filter(user, {
      sources: [],
      targets: [
        ...dns
          .filter((r) => !r.is_return)
          .map((r) => link(LinkDoctype.DELIVERY_NOTE, r)),
        ...sinvs.map((r) => link(LinkDoctype.SALES_INVOICE, r)),
      ],
      returns: dns
        .filter((r) => r.is_return)
        .map((r) => link(LinkDoctype.DELIVERY_NOTE, r)),
      payments: [],
    });
  }

  async deliveryNote(id: string, user: AuthUser): Promise<ConnectionsView> {
    const dn = await this.prisma.deliveryNote.findUnique({
      where: { id },
      select: {
        return_against_doc: { select: stockSel },
        items: {
          select: {
            sales_order_item: { select: { parent: { select: docSel } } },
          },
        },
      },
    });
    if (!dn) throw new NotFoundException('Không tìm thấy Delivery Note');
    const [sinvs, returns] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: {
          items: { some: { delivery_note_item: { parent_id: id } } },
        },
        select: docSel,
        orderBy: byCreated,
      }),
      this.prisma.deliveryNote.findMany({
        where: { return_against: id },
        select: stockSel,
        orderBy: byCreated,
      }),
    ]);
    const sos = uniq(dn.items.map((l) => l.sales_order_item?.parent));
    return this.filter(user, {
      sources: [
        ...(dn.return_against_doc
          ? [link(LinkDoctype.DELIVERY_NOTE, dn.return_against_doc)]
          : []),
        ...sos.map((r) => link(LinkDoctype.SALES_ORDER, r)),
      ],
      targets: sinvs.map((r) => link(LinkDoctype.SALES_INVOICE, r)),
      returns: returns.map((r) => link(LinkDoctype.DELIVERY_NOTE, r)),
      payments: [],
    });
  }

  async salesInvoice(id: string, user: AuthUser): Promise<ConnectionsView> {
    const inv = await this.prisma.salesInvoice.findUnique({
      where: { id },
      select: {
        items: {
          select: {
            sales_order_item: { select: { parent: { select: docSel } } },
            delivery_note_item: { select: { parent: { select: stockSel } } },
          },
        },
      },
    });
    if (!inv) throw new NotFoundException('Không tìm thấy Sales Invoice');
    const dns = uniq(inv.items.map((l) => l.delivery_note_item?.parent));
    const sos = uniq(inv.items.map((l) => l.sales_order_item?.parent));
    return this.filter(user, {
      sources: [
        ...sos.map((r) => link(LinkDoctype.SALES_ORDER, r)),
        ...dns.map((r) => link(LinkDoctype.DELIVERY_NOTE, r)),
      ],
      targets: [],
      returns: [],
      payments: await this.payments(InvoiceDoctype.SALES_INVOICE, id),
    });
  }

  // ---------- Payment ----------

  async paymentEntry(id: string, user: AuthUser): Promise<ConnectionsView> {
    const pe = await this.prisma.paymentEntry.findUnique({
      where: { id },
      select: { reference_doctype: true, reference_id: true },
    });
    if (!pe) throw new NotFoundException('Không tìm thấy Payment Entry');
    const inv =
      pe.reference_doctype === InvoiceDoctype.SALES_INVOICE
        ? await this.prisma.salesInvoice.findUnique({
            where: { id: pe.reference_id },
            select: docSel,
          })
        : await this.prisma.purchaseInvoice.findUnique({
            where: { id: pe.reference_id },
            select: docSel,
          });
    return this.filter(user, {
      sources: inv ? [link(pe.reference_doctype as LinkDoctype, inv)] : [],
      targets: [],
      returns: [],
      payments: [],
    });
  }

  // ---------- helpers ----------

  private async payments(
    doctype: InvoiceDoctype,
    id: string,
  ): Promise<DocLinkView[]> {
    const rows = await this.prisma.paymentEntry.findMany({
      where: { reference_doctype: doctype, reference_id: id },
      select: peSel,
      orderBy: byCreated,
    });
    return rows.map(peLink);
  }

  /** Chỉ giữ chứng từ user được xem (STOCK xem PO/PR nhưng không thấy hoá đơn, phiếu chi). */
  private filter(user: AuthUser, c: ConnectionsView): ConnectionsView {
    if (user.roles.includes(Role.ADMIN)) return c;
    const can = (l: DocLinkView): boolean => {
      if (l.doctype === LinkDoctype.PAYMENT_ENTRY)
        return user.roles.includes(
          l.payment_type === PaymentType.RECEIVE ? Role.SALES : Role.PURCHASE,
        );
      return READ_ROLES[l.doctype].some((r) => user.roles.includes(r));
    };
    return {
      sources: c.sources.filter(can),
      targets: c.targets.filter(can),
      returns: c.returns.filter(can),
      payments: c.payments.filter(can),
    };
  }
}

import { postingDateWhere } from '../../common/dto/doc-list-query.dto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { hasAnyRole } from '../../common/auth/roles.guard';
import { RequestContext } from '../../common/context/request-context';
import {
  assertDocStatus,
  DocStatus,
  lockDoc,
  nextDocName,
} from '../../common/document/document';
import { contains, pageArgs } from '../../common/dto/list-query.dto';
import { Paginated } from '../../common/dto/pagination-query.dto';
import { InvoiceDoctype, PaymentType, values } from '../../common/erp-enums';
import { businessToday } from '../../common/time';
import { PrismaService } from '../../prisma/prisma.service';
import { InvoiceRef, loadInvoice, setOutstanding, SIDE } from './invoice-ref';
import { PaymentEntryDto, PaymentListQueryDto } from './payment.dto';

type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;
const LABEL = 'Payment Entry';

const include = {
  mode_of_payment: { select: { name: true } },
} satisfies Prisma.PaymentEntryInclude;
type Row = Prisma.PaymentEntryGetPayload<{ include: typeof include }>;

/** Phiếu kèm tên hoá đơn và đối tác (cột polymorphic, tra thêm). */
export type PaymentEntryRow = Row & {
  reference_name: string | null;
  party_name: string | null;
};

/** Receive cần SALES, Pay cần PURCHASE (docs/MiniERP_Roles.md); ADMIN được cả hai. */
function allowedTypes(): PaymentType[] {
  const roles = RequestContext.user?.roles ?? [];
  return values(PaymentType).filter((t) =>
    hasAnyRole(roles, [t === PaymentType.RECEIVE ? Role.SALES : Role.PURCHASE]),
  );
}

function assertAllowed(type: string): void {
  if (!allowedTypes().includes(type as PaymentType)) {
    throw new ForbiddenException(
      type === PaymentType.RECEIVE
        ? 'Phiếu thu (Receive) cần role SALES'
        : 'Phiếu chi (Pay) cần role PURCHASE',
    );
  }
}

/**
 * Payment Entry (Overview 5.7): 1 phiếu ↔ 1 hoá đơn, 1 hoá đơn trả nhiều lần.
 * Submit trừ outstanding_amount, cancel cộng lại; status hoá đơn tính lại mỗi lần.
 */
@Injectable()
export class PaymentEntryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: PaymentListQueryDto): Promise<Paginated<PaymentEntryRow>> {
    const allowed = allowedTypes().filter(
      (t) => !q.payment_type || t === q.payment_type,
    );
    const where: Prisma.PaymentEntryWhereInput = {
      payment_type: { in: allowed },
      ...(q.q
        ? { OR: [{ name: contains(q.q) }, { reference_no: contains(q.q) }] }
        : {}),
      ...(q.reference_id ? { reference_id: q.reference_id } : {}),
      ...(q.party_id ? { party_id: q.party_id } : {}),
      ...(q.docstatus !== undefined ? { docstatus: q.docstatus } : {}),
      ...postingDateWhere(q),
    };
    const [rows, total] = await Promise.all([
      this.prisma.paymentEntry.findMany({
        where,
        include,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.paymentEntry.count({ where }),
    ]);
    return {
      data: await this.decorate(rows),
      total,
      page: q.page,
      page_size: q.page_size,
    };
  }

  async get(id: string): Promise<PaymentEntryRow> {
    const row = await this.prisma.paymentEntry.findUnique({
      where: { id },
      include,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy ${LABEL}`);
    assertAllowed(row.payment_type);
    return (await this.decorate([row]))[0];
  }

  /** Tạo Draft. Bỏ trống paid_amount = trả hết phần còn nợ (giống "Make Payment" của ERPNext). */
  async create(dto: PaymentEntryDto): Promise<PaymentEntryRow> {
    const id = await this.prisma.$transaction(async (tx) => {
      const data = await this.prepare(tx, dto);
      const pe = await tx.paymentEntry.create({
        data: {
          ...data,
          name: await nextDocName(tx, 'PE-'),
          created_by: RequestContext.userId,
        },
      });
      return pe.id;
    });
    return this.get(id);
  }

  async update(id: string, dto: PaymentEntryDto): Promise<PaymentEntryRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'payment_entry', id, LABEL),
        DocStatus.DRAFT,
        'sửa',
      );
      const pe = await tx.paymentEntry.findUniqueOrThrow({ where: { id } });
      assertAllowed(pe.payment_type);
      await tx.paymentEntry.update({
        where: { id },
        data: await this.prepare(tx, dto),
      });
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'payment_entry', id, LABEL),
        DocStatus.DRAFT,
        'xoá',
      );
      const pe = await tx.paymentEntry.findUniqueOrThrow({ where: { id } });
      assertAllowed(pe.payment_type);
      await tx.paymentEntry.delete({ where: { id } });
    });
  }

  /** Lock phiếu rồi lock hoá đơn; kiểm tra lại số còn nợ (có thể đã có phiếu khác submit trước). */
  async submit(id: string): Promise<PaymentEntryRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'payment_entry', id, LABEL),
        DocStatus.DRAFT,
        'submit',
      );
      const pe = await tx.paymentEntry.findUniqueOrThrow({ where: { id } });
      assertAllowed(pe.payment_type);
      const inv = await this.lockInvoice(
        tx,
        pe.reference_doctype as InvoiceDoctype,
        pe.reference_id,
      );
      if (inv.docstatus !== DocStatus.SUBMITTED) {
        throw new ConflictException(`${inv.name} chưa submit hoặc đã huỷ`);
      }
      if (pe.paid_amount.gt(inv.outstanding_amount)) {
        throw new BadRequestException(
          `Số tiền ${pe.paid_amount.toString()} vượt số còn nợ ${inv.outstanding_amount.toString()} của ${inv.name}`,
        );
      }
      await setOutstanding(
        tx,
        inv,
        inv.outstanding_amount.minus(pe.paid_amount),
      );
      await tx.paymentEntry.update({
        where: { id },
        data: {
          docstatus: DocStatus.SUBMITTED,
          posting_date: businessToday(),
          updated_by: RequestContext.userId,
        },
      });
    });
    return this.get(id);
  }

  /** Cancel: cộng lại outstanding cho hoá đơn. */
  async cancel(id: string): Promise<PaymentEntryRow> {
    await this.prisma.$transaction(async (tx) => {
      assertDocStatus(
        await lockDoc(tx, 'payment_entry', id, LABEL),
        DocStatus.SUBMITTED,
        'cancel',
      );
      const pe = await tx.paymentEntry.findUniqueOrThrow({ where: { id } });
      assertAllowed(pe.payment_type);
      const inv = await this.lockInvoice(
        tx,
        pe.reference_doctype as InvoiceDoctype,
        pe.reference_id,
      );
      await setOutstanding(
        tx,
        inv,
        inv.outstanding_amount.plus(pe.paid_amount),
      );
      await tx.paymentEntry.update({
        where: { id },
        data: {
          docstatus: DocStatus.CANCELLED,
          updated_by: RequestContext.userId,
        },
      });
    });
    return this.get(id);
  }

  private async lockInvoice(
    tx: Tx,
    doctype: InvoiceDoctype,
    id: string,
  ): Promise<InvoiceRef> {
    await lockDoc(tx, SIDE[doctype].table, id, SIDE[doctype].label);
    return (await loadInvoice(tx, doctype, id))!;
  }

  private async prepare(tx: Tx, dto: PaymentEntryDto) {
    const side = SIDE[dto.reference_doctype];
    assertAllowed(side.payment_type);
    const inv = await loadInvoice(tx, dto.reference_doctype, dto.reference_id);
    if (!inv) throw new BadRequestException(`${side.label} không tồn tại`);
    if (inv.docstatus !== DocStatus.SUBMITTED) {
      throw new ConflictException(
        `Chỉ thanh toán hoá đơn đã submit (${inv.name})`,
      );
    }
    if (!inv.outstanding_amount.gt(0)) {
      throw new ConflictException(`${inv.name} đã thanh toán đủ`);
    }
    const errors: string[] = [];
    const mode = await tx.modeOfPayment.findUnique({
      where: { id: dto.mode_of_payment_id },
    });
    if (!mode) errors.push('Phương thức thanh toán không tồn tại');
    const paid =
      dto.paid_amount !== undefined
        ? new D(dto.paid_amount)
        : inv.outstanding_amount;
    if (!paid.gt(0)) errors.push('paid_amount phải > 0');
    if (paid.gt(inv.outstanding_amount)) {
      errors.push(
        `paid_amount ${paid.toString()} vượt số còn nợ ${inv.outstanding_amount.toString()} của ${inv.name}`,
      );
    }
    if (errors.length) throw new BadRequestException(errors);
    return {
      posting_date: businessToday(),
      payment_type: side.payment_type,
      party_type: side.party_type,
      party_id: inv.party_id,
      reference_doctype: dto.reference_doctype,
      reference_id: inv.id,
      mode_of_payment_id: dto.mode_of_payment_id,
      paid_amount: paid,
      reference_no: dto.reference_no ?? null,
      updated_by: RequestContext.userId,
    };
  }

  /** Thêm reference_name (số hoá đơn) và party_name — tra theo lô, không N+1. */
  private async decorate(rows: Row[]): Promise<PaymentEntryRow[]> {
    const ids = (
      type: string,
      field: 'reference_id' | 'party_id',
      key: string,
    ) =>
      rows
        .filter((r) => r[key as 'reference_doctype' | 'party_type'] === type)
        .map((r) => r[field]);
    const [sinv, pinv, customers, suppliers] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: {
          id: {
            in: ids(
              InvoiceDoctype.SALES_INVOICE,
              'reference_id',
              'reference_doctype',
            ),
          },
        },
        select: { id: true, name: true },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: {
          id: {
            in: ids(
              InvoiceDoctype.PURCHASE_INVOICE,
              'reference_id',
              'reference_doctype',
            ),
          },
        },
        select: { id: true, name: true },
      }),
      this.prisma.customer.findMany({
        where: { id: { in: ids('Customer', 'party_id', 'party_type') } },
        select: { id: true, customer_name: true },
      }),
      this.prisma.supplier.findMany({
        where: { id: { in: ids('Supplier', 'party_id', 'party_type') } },
        select: { id: true, supplier_name: true },
      }),
    ]);
    const refName = new Map([...sinv, ...pinv].map((i) => [i.id, i.name]));
    const partyName = new Map<string, string>([
      ...customers.map((c) => [c.id, c.customer_name] as [string, string]),
      ...suppliers.map((s) => [s.id, s.supplier_name] as [string, string]),
    ]);
    return rows.map((r) => ({
      ...r,
      reference_name: refName.get(r.reference_id) ?? null,
      party_name: partyName.get(r.party_id) ?? null,
    }));
  }
}

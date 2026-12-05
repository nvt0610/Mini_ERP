import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import type { ComponentType, ReactNode } from 'react'
import type { IPage, S } from '@/api/types'
import type { Perm } from '@/auth/permissions'
import type { ILinkSource } from '../LinkSelect'

export interface IDocBase {
  id: string
  name: string
  docstatus: number
  status?: string | null
  posting_date: string
  is_return?: boolean
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface IDocResource<T> {
  key: string
  base: string
  useList: (q?: any) => UseQueryResult<IPage<T>>
  useOne: (id: string | undefined) => UseQueryResult<T>
  useConnections?: (id: string | undefined) => UseQueryResult<S['ConnectionsView']>
  useCreate?: () => UseMutationResult<T, Error, any>
  useUpdate?: () => UseMutationResult<T, Error, { id: string; body: any }>
  useRemove?: () => UseMutationResult<void, Error, string>
  useAction?: (action: string) => UseMutationResult<T, Error, string>
}

/** Form dòng hàng dùng chung (DocForm). Giá trị form đều là chuỗi, '' = để trống. */
export interface IDocFormConfig {
  party?: { field: 'supplier_id' | 'customer_id'; label: string; source: ILinkSource<any> }
  date?: { field: 'schedule_date' | 'delivery_date' | 'due_date'; label: string }
  /** Stock Entry: chọn loại phiếu → kho xuất/kho nhập + basic_rate. */
  stockEntry?: boolean
  line: {
    /** Có kho trên dòng (PO/PR/SO/DN). */
    warehouse?: boolean
    /** Giá mặc định khi chọn item. */
    rate?: 'buying' | 'selling'
    /** Dòng link chứng từ nguồn → khoá item. field = id dòng nguồn, view = object có parent.name. */
    source?: { field: string; view: string; label: string }
    /** Hiện tồn hiện có cạnh ô số lượng (SO/DN). */
    stockHint?: boolean
  }
}

/** "Tạo tiếp": POST endpoint tạo Draft chứng từ sau, rồi mở nó. */
export interface INextAction<T> {
  label: string
  show: (doc: T) => boolean
  /** vd. id => `/api/purchase-receipts/from-purchase-order/${id}` */
  endpoint: (id: string) => string
  /** Đường dẫn FE của chứng từ mới + khoá cache cần làm mới. */
  to: string
  invalidate: string
}

export interface IDocActions<T> {
  /** PO/SO: Đóng / Mở lại. */
  closable?: boolean
  next?: INextAction<T>[]
  /** PR/DN: dialog trả hàng → POST {base}/:id/make-return. */
  makeReturn?: boolean
  /** Hoá đơn: nút Tạo phiếu thu/chi. */
  payment?: { doctype: S['InvoiceDoctype']; label: string; perm: Perm }
  /** Câu xác nhận khi Submit, nói rõ tác động. */
  submitHint?: (doc: T) => string
}

export interface IDocFormProps<T> {
  doc?: T
  onDirtyChange?: (dirty: boolean) => void
}

/** Cấu hình một loại chứng từ: list + chi tiết + form dùng chung (skill erp-document-ui mục 1). */
export interface IDocConfig<T extends IDocBase, TItem = unknown> {
  /** Đường dẫn FE, vd. /purchase-orders */
  path: string
  title: string
  /** Tên 1 chứng từ, vd. "Đơn mua hàng" */
  singular: string
  perm: Perm
  resource: IDocResource<T>
  /** Lọc đối tác trên danh sách. */
  party?: { key: 'supplier_id' | 'customer_id' | 'party_id'; label: string; source: ILinkSource<any> }
  /** Giá trị status để lọc nhiều (enum ERPNext). */
  statuses?: readonly string[]
  /** Tab trên danh sách: key query → [giá trị, nhãn][] (vd. is_return). */
  tabs?: { key: string; items: { value: string | undefined; label: string; perm?: Perm }[] }
  /** Filter riêng thêm vào FilterBar. */
  extraFilters?: (q: Record<string, string | string[] | undefined>, set: (p: Record<string, string | undefined>) => void) => ReactNode
  columns: ColumnDef<T, any>[]
  /** Phần đầu chứng từ (chi tiết). */
  fields: (doc: T) => { label: string; value: ReactNode }[]
  items?: (doc: T) => TItem[]
  itemColumns?: ColumnDef<TItem, any>[]
  /** Có khối Liên kết (GET /:id/connections). */
  connections?: boolean
  /** Form dòng hàng chuẩn. */
  form?: IDocFormConfig
  /** Form riêng (Payment Entry) — thay cho `form`. */
  FormComponent?: ComponentType<IDocFormProps<T>>
  /** Draft này có sửa được không (phiếu trả: không). Mặc định: có. */
  editable?: (doc: T) => boolean
  actions?: IDocActions<T>
  /** In được (docstatus 1): tiêu đề trên bản in. */
  print?: { title: string }
}
/** Cấu hình bất kể kiểu dòng hàng — cho component chỉ đọc phần chung. */
export type AnyDocConfig<T extends IDocBase> = IDocConfig<T, any>
/* eslint-enable @typescript-eslint/no-explicit-any */

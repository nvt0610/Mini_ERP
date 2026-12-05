import type { UseQueryResult } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import type { ReactNode } from 'react'
import type { IPage, S } from '@/api/types'
import type { Perm } from '@/auth/permissions'
import type { ILinkSource } from '../LinkSelect'

export interface IDocBase {
  id: string
  name: string
  docstatus: number
  status?: string | null
  posting_date: string
}

/** Cấu hình một loại chứng từ: list + chi tiết dùng chung (skill erp-document-ui mục 1). */
export interface IDocConfig<T extends IDocBase, TItem = unknown> {
  /** Đường dẫn FE, vd. /purchase-orders */
  path: string
  title: string
  /** Tên 1 chứng từ, vd. "Đơn mua hàng" */
  singular: string
  perm: Perm
  resource: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useList: (q?: any) => UseQueryResult<IPage<T>>
    useOne: (id: string | undefined) => UseQueryResult<T>
    useConnections?: (id: string | undefined) => UseQueryResult<S['ConnectionsView']>
  }
  /** Lọc đối tác trên danh sách. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  party?: { key: 'supplier_id' | 'customer_id' | 'party_id'; label: string; source: ILinkSource<any> }
  /** Giá trị status để lọc nhiều (enum ERPNext). */
  statuses?: readonly string[]
  /** Tab trên danh sách: key query → [giá trị, nhãn][] (vd. is_return). */
  tabs?: { key: string; items: { value: string | undefined; label: string; perm?: Perm }[] }
  /** Filter riêng thêm vào FilterBar. */
  extraFilters?: (q: Record<string, string | string[] | undefined>, set: (p: Record<string, string | undefined>) => void) => ReactNode
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[]
  /** Phần đầu chứng từ (chi tiết). */
  fields: (doc: T) => { label: string; value: ReactNode }[]
  items?: (doc: T) => TItem[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  itemColumns?: ColumnDef<TItem, any>[]
  /** Có khối Liên kết (GET /:id/connections). */
  connections?: boolean
}

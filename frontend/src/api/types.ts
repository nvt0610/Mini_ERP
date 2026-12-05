// Alias ngắn cho type sinh từ OpenAPI. CHỈ alias — không định nghĩa DTO bằng tay.
import type { components, paths } from './schema'

export type S = components['schemas']
export type Paths = paths
export type Role = S['Role']
export type AuthUser = S['UserView']

export interface IPage<T> {
  data: T[]
  total: number
  page: number
  page_size: number
}

/** Query string của GET một path, vd. ListQuery<'/api/purchase-orders'>. */
export type ListQuery<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } }
  ? NonNullable<Q>
  : never

/** Path có GET danh sách. */
export type ApiPath = keyof paths & string

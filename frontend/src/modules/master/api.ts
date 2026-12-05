import { resource } from '@/api/resource'
import type { ListQuery, S } from '@/api/types'
import type { ILinkSource } from '@/components/erp/LinkSelect'

export const items = resource<S['ItemView'], ListQuery<'/api/items'>, S['CreateItemDto'], S['UpdateItemDto']>(
  '/api/items',
  { key: 'items' },
)
export const itemGroups = resource<S['ItemGroupView'], ListQuery<'/api/item-groups'>, S['CreateNamedDto'], S['UpdateNamedDto']>(
  '/api/item-groups',
  { key: 'item-groups' },
)
export const uoms = resource<S['UomView'], ListQuery<'/api/uoms'>, S['CreateNamedDto'], S['UpdateNamedDto']>('/api/uoms', {
  key: 'uoms',
})
export const warehouses = resource<S['WarehouseView'], ListQuery<'/api/warehouses'>, S['CreateNamedDto'], S['UpdateNamedDto']>(
  '/api/warehouses',
  { key: 'warehouses' },
)
export const customers = resource<S['CustomerView'], ListQuery<'/api/customers'>, S['CreateCustomerDto'], S['UpdateCustomerDto']>(
  '/api/customers',
  { key: 'customers' },
)
export const suppliers = resource<S['SupplierView'], ListQuery<'/api/suppliers'>, S['CreateSupplierDto'], S['UpdateSupplierDto']>(
  '/api/suppliers',
  { key: 'suppliers' },
)
export const modesOfPayment = resource<
  S['ModeOfPaymentView'],
  ListQuery<'/api/modes-of-payment'>,
  S['CreateNamedDto'],
  S['UpdateNamedDto']
>('/api/modes-of-payment', { key: 'modes-of-payment' })

// Nguồn cho LinkSelect
export const itemLink: ILinkSource<S['ItemView']> = {
  ...items,
  getLabel: (r) => `${r.item_code} · ${r.item_name}`,
  hasDisabled: true,
}
export const itemGroupLink: ILinkSource<S['ItemGroupView']> = { ...itemGroups, getLabel: (r) => r.name }
export const uomLink: ILinkSource<S['UomView']> = { ...uoms, getLabel: (r) => r.name }
export const warehouseLink: ILinkSource<S['WarehouseView']> = { ...warehouses, getLabel: (r) => r.name, hasDisabled: true }
export const customerLink: ILinkSource<S['CustomerView']> = {
  ...customers,
  getLabel: (r) => r.customer_name,
  hasDisabled: true,
}
export const supplierLink: ILinkSource<S['SupplierView']> = {
  ...suppliers,
  getLabel: (r) => r.supplier_name,
  hasDisabled: true,
}
export const modeOfPaymentLink: ILinkSource<S['ModeOfPaymentView']> = {
  ...modesOfPayment,
  getLabel: (r) => r.name,
}

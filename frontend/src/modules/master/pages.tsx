import type { S } from '@/api/types'
import { textCol } from '@/components/erp/doc/columns'
import { BoolBadge } from '@/components/erp/badges'
import { Money, Qty } from '@/components/erp/format'
import { MasterCrudPage, type IMasterConfig, type IMasterField } from '@/components/erp/MasterCrudPage'
import {
  customers,
  itemGroupLink,
  itemGroups,
  items,
  modesOfPayment,
  suppliers,
  uomLink,
  uoms,
  warehouses,
} from './api'

const nameField: IMasterField = { name: 'name', label: 'Tên', type: 'text', required: true }
const disabledField: IMasterField = { name: 'disabled', label: 'Đang dùng', type: 'bool', editOnly: true }
const nameCol = <T extends { name: string }>() => textCol<T>('name', 'Tên', (r) => <span className="font-medium">{r.name}</span>)

type Named = { id: string; name: string }
const named = <T extends Named>(
  title: string,
  singular: string,
  resource: IMasterConfig<T>['resource'],
  opts: { perm?: IMasterConfig<T>['perm']; hasDisabled?: boolean } = {},
): IMasterConfig<T> => ({
  title,
  singular,
  perm: opts.perm ?? 'item',
  resource,
  hasDisabled: opts.hasDisabled,
  columns: [nameCol<T>()],
  fields: opts.hasDisabled ? [nameField, disabledField] : [nameField],
  searchPlaceholder: 'Tìm theo tên…',
  label: (r) => r.name,
})

const r = <T,>(x: unknown) => x as IMasterConfig<T & { id: string }>['resource']

const itemConfig: IMasterConfig<S['ItemView']> = {
  title: 'Mặt hàng',
  singular: 'Mặt hàng',
  perm: 'item',
  resource: r<S['ItemView']>(items),
  hasDisabled: true,
  searchPlaceholder: 'Tìm mã / tên hàng…',
  extraFilters: [{ key: 'item_group_id', label: 'Nhóm hàng', source: itemGroupLink }],
  label: (x) => `${x.item_code} · ${x.item_name}`,
  columns: [
    textCol('code', 'Mã hàng', (x) => <span className="font-medium">{x.item_code}</span>),
    textCol('name', 'Tên hàng', (x) => x.item_name),
    textCol('group', 'Nhóm', (x) => x.item_group.name),
    textCol('uom', 'ĐVT', (x) => x.uom.name),
    textCol('stock', 'Quản lý tồn', (x) => <BoolBadge value={x.is_stock_item} />),
    { id: 'min', header: 'Tồn tối thiểu', cell: ({ row }) => <Qty value={row.original.min_qty} />, meta: { align: 'right' } },
    { id: 'buy', header: 'Giá mua', cell: ({ row }) => <Money value={row.original.standard_buying_rate} />, meta: { align: 'right' } },
    { id: 'sell', header: 'Giá bán', cell: ({ row }) => <Money value={row.original.standard_selling_rate} />, meta: { align: 'right' } },
  ],
  fields: [
    {
      name: 'item_code',
      label: 'Mã hàng',
      type: 'text',
      required: true,
      createOnly: true,
      hint: 'Chữ, số và . _ - /',
      pattern: { regex: /^[A-Za-z0-9._\-/]+$/, message: 'Mã hàng chỉ gồm chữ, số và . _ - /' },
    },
    { name: 'item_name', label: 'Tên hàng', type: 'text', required: true },
    { name: 'item_group_id', label: 'Nhóm hàng', type: 'link', required: true, source: itemGroupLink },
    { name: 'uom_id', label: 'Đơn vị tính', type: 'link', required: true, source: uomLink },
    { name: 'min_qty', label: 'Tồn tối thiểu', type: 'decimal', scale: 3, hint: '0 = không cảnh báo' },
    { name: 'standard_buying_rate', label: 'Giá mua chuẩn', type: 'decimal' },
    { name: 'standard_selling_rate', label: 'Giá bán chuẩn', type: 'decimal' },
    { name: 'is_stock_item', label: 'Quản lý tồn kho', type: 'bool' },
    disabledField,
  ],
}

const partyFields = (nameKey: string, label: string): IMasterField[] => [
  { name: nameKey, label, type: 'text', required: true },
  { name: 'phone', label: 'Điện thoại', type: 'text' },
  { name: 'email', label: 'Email', type: 'email' },
  disabledField,
]

const customerConfig: IMasterConfig<S['CustomerView']> = {
  title: 'Khách hàng',
  singular: 'Khách hàng',
  perm: 'customer',
  resource: r<S['CustomerView']>(customers),
  hasDisabled: true,
  searchPlaceholder: 'Tìm tên khách…',
  label: (x) => x.customer_name,
  columns: [
    textCol('name', 'Tên khách hàng', (x) => <span className="font-medium">{x.customer_name}</span>),
    textCol('phone', 'Điện thoại', (x) => x.phone ?? '—'),
    textCol('email', 'Email', (x) => x.email ?? '—'),
  ],
  fields: partyFields('customer_name', 'Tên khách hàng'),
}

const supplierConfig: IMasterConfig<S['SupplierView']> = {
  title: 'Nhà cung cấp',
  singular: 'Nhà cung cấp',
  perm: 'supplier',
  resource: r<S['SupplierView']>(suppliers),
  hasDisabled: true,
  searchPlaceholder: 'Tìm tên NCC…',
  label: (x) => x.supplier_name,
  columns: [
    textCol('name', 'Tên nhà cung cấp', (x) => <span className="font-medium">{x.supplier_name}</span>),
    textCol('phone', 'Điện thoại', (x) => x.phone ?? '—'),
    textCol('email', 'Email', (x) => x.email ?? '—'),
  ],
  fields: partyFields('supplier_name', 'Tên nhà cung cấp'),
}

const itemGroupConfig = named<S['ItemGroupView']>('Nhóm hàng', 'Nhóm hàng', r(itemGroups))
const uomConfig = named<S['UomView']>('Đơn vị tính', 'Đơn vị tính', r(uoms))
const warehouseConfig = named<S['WarehouseView']>('Kho', 'Kho', r(warehouses), { hasDisabled: true })
const mopConfig = named<S['ModeOfPaymentView']>('Phương thức thanh toán', 'Phương thức', r(modesOfPayment), {
  perm: 'mode-of-payment',
})

export const ItemsPage = () => <MasterCrudPage config={itemConfig} />
export const ItemGroupsPage = () => <MasterCrudPage config={itemGroupConfig} />
export const UomsPage = () => <MasterCrudPage config={uomConfig} />
export const WarehousesPage = () => <MasterCrudPage config={warehouseConfig} />
export const CustomersPage = () => <MasterCrudPage config={customerConfig} />
export const SuppliersPage = () => <MasterCrudPage config={supplierConfig} />
export const ModesOfPaymentPage = () => <MasterCrudPage config={mopConfig} />

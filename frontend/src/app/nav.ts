// NGUỒN DUY NHẤT cho menu, breadcrumb và quyền vào route. Thêm trang = thêm 1 dòng ở đây + 1 route ở router.tsx.
import {
  Bell,
  Boxes,
  ClipboardList,
  CreditCard,
  FileInput,
  FileOutput,
  FileText,
  FolderTree,
  HandCoins,
  LayoutDashboard,
  ListChecks,
  NotebookTabs,
  PackageCheck,
  PackageMinus,
  Receipt,
  ReceiptText,
  Ruler,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
  UserCog,
  Users,
  Wallet,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import type { Perm } from '@/auth/permissions'

export interface INavItem {
  path: string
  label: string
  icon: LucideIcon
  perm: Perm
  /** Ẩn khỏi sidebar (vẫn có route + breadcrumb). */
  hidden?: boolean
}

export interface INavGroup {
  label?: string
  items: INavItem[]
}

export const NAV: INavGroup[] = [
  {
    items: [
      { path: '/', label: 'Trang chủ', icon: LayoutDashboard, perm: 'common' },
      { path: '/notifications', label: 'Thông báo', icon: Bell, perm: 'common' },
    ],
  },
  {
    label: 'Mua hàng',
    items: [
      { path: '/purchase-orders', label: 'Đơn mua hàng', icon: ShoppingCart, perm: 'purchase-order' },
      { path: '/purchase-receipts', label: 'Phiếu nhập hàng', icon: PackageCheck, perm: 'purchase-receipt' },
      { path: '/purchase-invoices', label: 'Hoá đơn mua', icon: Receipt, perm: 'purchase-invoice' },
    ],
  },
  {
    label: 'Bán hàng',
    items: [
      { path: '/sales-orders', label: 'Đơn bán hàng', icon: ClipboardList, perm: 'sales-order' },
      { path: '/delivery-notes', label: 'Phiếu xuất hàng', icon: Truck, perm: 'delivery-note' },
      { path: '/sales-invoices', label: 'Hoá đơn bán', icon: ReceiptText, perm: 'sales-invoice' },
    ],
  },
  {
    label: 'Thu chi',
    items: [
      { path: '/payment-entries', label: 'Phiếu thu / chi', icon: CreditCard, perm: 'payment-entry' },
      { path: '/accounts/receivable', label: 'Công nợ phải thu', icon: HandCoins, perm: 'receivable' },
      { path: '/accounts/payable', label: 'Công nợ phải trả', icon: Wallet, perm: 'payable' },
    ],
  },
  {
    label: 'Kho',
    items: [
      { path: '/stock/balance', label: 'Tồn kho', icon: Boxes, perm: 'stock-balance' },
      { path: '/stock/ledger', label: 'Sổ kho', icon: NotebookTabs, perm: 'stock-ledger' },
      { path: '/stock-entries', label: 'Phiếu kho', icon: PackageMinus, perm: 'stock-entry' },
    ],
  },
  {
    label: 'Báo cáo',
    items: [
      { path: '/reports/sales-register', label: 'Sổ bán hàng', icon: FileOutput, perm: 'sales-register' },
      { path: '/reports/purchase-register', label: 'Sổ mua hàng', icon: FileInput, perm: 'purchase-register' },
    ],
  },
  {
    label: 'Danh mục',
    items: [
      { path: '/items', label: 'Mặt hàng', icon: ListChecks, perm: 'item' },
      { path: '/item-groups', label: 'Nhóm hàng', icon: FolderTree, perm: 'item' },
      { path: '/uoms', label: 'Đơn vị tính', icon: Ruler, perm: 'item' },
      { path: '/warehouses', label: 'Kho', icon: Warehouse, perm: 'item' },
      { path: '/customers', label: 'Khách hàng', icon: Users, perm: 'customer' },
      { path: '/suppliers', label: 'Nhà cung cấp', icon: Store, perm: 'supplier' },
      { path: '/modes-of-payment', label: 'Phương thức thanh toán', icon: FileText, perm: 'mode-of-payment' },
    ],
  },
  {
    label: 'Quản trị',
    items: [
      { path: '/admin/users', label: 'Người dùng', icon: UserCog, perm: 'user' },
      { path: '/admin/integrity', label: 'Kiểm tra toàn vẹn', icon: ShieldCheck, perm: 'integrity' },
    ],
  },
  {
    items: [{ path: '/account', label: 'Tài khoản của tôi', icon: ScrollText, perm: 'common', hidden: true }],
  },
]

export const NAV_ITEMS: INavItem[] = NAV.flatMap((g) => g.items)

export function navItem(path: string): INavItem {
  const it = NAV_ITEMS.find((i) => i.path === path)
  if (!it) throw new Error(`Thiếu mục nav cho ${path}`)
  return it
}

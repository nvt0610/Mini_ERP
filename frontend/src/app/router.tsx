import { lazy, type ComponentType, type ReactNode } from 'react'
import { createBrowserRouter, Outlet, type RouteObject } from 'react-router'
import { RequireAuth, RequirePerm } from '@/auth/guards'
import { LoginPage } from '@/modules/account/LoginPage'
import { AppShell } from './layout/AppShell'
import { AuthLayout } from './layout/AuthLayout'
import { NotFound, RouteError } from './layout/ErrorPages'
import { navItem } from './nav'

/** Tách chunk theo module: mỗi file pages chỉ tải khi vào route của nó (Suspense ở AppShell). */
function lz<M, K extends keyof M>(load: () => Promise<M>, key: K) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return lazy(() => load().then((m) => ({ default: m[key] as M[K] & ComponentType<any> })))
}
const buyingP = () => import('@/modules/buying/pages')
const sellingP = () => import('@/modules/selling/pages')
const paymentP = () => import('@/modules/payment/pages')
const stockDocsP = () => import('@/modules/stock/doc-pages')
const stockP = () => import('@/modules/stock/pages')
const masterP = () => import('@/modules/master/pages')
const reportP = () => import('@/modules/report/pages')
const adminP = () => import('@/modules/admin/UsersPage')

const DashboardPage = lz(() => import('@/modules/dashboard/DashboardPage'), 'DashboardPage')
const AccountPage = lz(() => import('@/modules/account/AccountPage'), 'AccountPage')
const NotificationsPage = lz(() => import('@/modules/notification/NotificationsPage'), 'NotificationsPage')
const AgingPage = lz(() => import('@/modules/payment/AgingPage'), 'AgingPage')
const UserCreatePage = lz(() => import('@/modules/admin/UserForms'), 'UserCreatePage')
const UsersPage = lz(adminP, 'UsersPage')
const UserDetailPage = lz(adminP, 'UserDetailPage')
const IntegrityPage = lz(reportP, 'IntegrityPage')
const RegisterPage = lz(reportP, 'RegisterPage')
const StockBalancePage = lz(stockP, 'StockBalancePage')
const StockLedgerPage = lz(stockP, 'StockLedgerPage')
const ThemePreviewPage = lz(() => import('./theme/ThemePreviewPage'), 'ThemePreviewPage')

const buying = {
  PurchaseOrderList: lz(buyingP, 'PurchaseOrderList'),
  PurchaseOrderDetail: lz(buyingP, 'PurchaseOrderDetail'),
  PurchaseOrderNew: lz(buyingP, 'PurchaseOrderNew'),
  PurchaseReceiptList: lz(buyingP, 'PurchaseReceiptList'),
  PurchaseReceiptDetail: lz(buyingP, 'PurchaseReceiptDetail'),
  PurchaseReceiptNew: lz(buyingP, 'PurchaseReceiptNew'),
  PurchaseInvoiceList: lz(buyingP, 'PurchaseInvoiceList'),
  PurchaseInvoiceDetail: lz(buyingP, 'PurchaseInvoiceDetail'),
  PurchaseInvoiceNew: lz(buyingP, 'PurchaseInvoiceNew'),
}
const selling = {
  SalesOrderList: lz(sellingP, 'SalesOrderList'),
  SalesOrderDetail: lz(sellingP, 'SalesOrderDetail'),
  SalesOrderNew: lz(sellingP, 'SalesOrderNew'),
  DeliveryNoteList: lz(sellingP, 'DeliveryNoteList'),
  DeliveryNoteDetail: lz(sellingP, 'DeliveryNoteDetail'),
  DeliveryNoteNew: lz(sellingP, 'DeliveryNoteNew'),
  SalesInvoiceList: lz(sellingP, 'SalesInvoiceList'),
  SalesInvoiceDetail: lz(sellingP, 'SalesInvoiceDetail'),
  SalesInvoiceNew: lz(sellingP, 'SalesInvoiceNew'),
}
const payment = {
  PaymentEntryList: lz(paymentP, 'PaymentEntryList'),
  PaymentEntryDetail: lz(paymentP, 'PaymentEntryDetail'),
  PaymentEntryNew: lz(paymentP, 'PaymentEntryNew'),
}
const stockDocs = {
  StockEntryList: lz(stockDocsP, 'StockEntryList'),
  StockEntryDetail: lz(stockDocsP, 'StockEntryDetail'),
  StockEntryNew: lz(stockDocsP, 'StockEntryNew'),
}
const master = {
  ItemsPage: lz(masterP, 'ItemsPage'),
  ItemGroupsPage: lz(masterP, 'ItemGroupsPage'),
  UomsPage: lz(masterP, 'UomsPage'),
  WarehousesPage: lz(masterP, 'WarehousesPage'),
  CustomersPage: lz(masterP, 'CustomersPage'),
  SuppliersPage: lz(masterP, 'SuppliersPage'),
  ModesOfPaymentPage: lz(masterP, 'ModesOfPaymentPage'),
}

/** Trang đơn: quyền + breadcrumb lấy từ nav.ts. */
function page(path: string, element: ReactNode): RouteObject {
  const it = navItem(path)
  return {
    path: path.slice(1),
    handle: { crumb: it.label },
    element: <RequirePerm perm={it.perm}>{element}</RequirePerm>,
  }
}

/** Chứng từ: list + /new + /:id. /new cần quyền ghi. */
function doc(path: string, list: ReactNode, detail: ReactNode, create: ReactNode): RouteObject {
  const it = navItem(path)
  return {
    path: path.slice(1),
    handle: { crumb: it.label },
    element: (
      <RequirePerm perm={it.perm}>
        <Outlet />
      </RequirePerm>
    ),
    children: [
      { index: true, element: list },
      {
        path: 'new',
        handle: { crumb: 'Tạo mới' },
        element: (
          <RequirePerm perm={it.perm} action="write">
            {create}
          </RequirePerm>
        ),
      },
      { path: ':id', handle: { crumb: 'Chi tiết' }, element: detail },
    ],
  }
}

export const routes: RouteObject[] = [
  {
    element: <AuthLayout />,
    children: [{ path: 'login', element: <LoginPage /> }],
  },
  {
    path: '/',
    handle: { crumb: 'Trang chủ' },
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    children: [
      {
        // Lỗi trong 1 trang chỉ thay phần nội dung, giữ header + menu.
        errorElement: <RouteError />,
        children: [
          { index: true, element: <DashboardPage /> },
          page('/notifications', <NotificationsPage />),
          { path: 'account', handle: { crumb: 'Tài khoản' }, element: <AccountPage /> },

          doc('/purchase-orders', <buying.PurchaseOrderList />, <buying.PurchaseOrderDetail />, <buying.PurchaseOrderNew />),
          doc('/purchase-receipts', <buying.PurchaseReceiptList />, <buying.PurchaseReceiptDetail />, <buying.PurchaseReceiptNew />),
          doc('/purchase-invoices', <buying.PurchaseInvoiceList />, <buying.PurchaseInvoiceDetail />, <buying.PurchaseInvoiceNew />),
          doc('/sales-orders', <selling.SalesOrderList />, <selling.SalesOrderDetail />, <selling.SalesOrderNew />),
          doc('/delivery-notes', <selling.DeliveryNoteList />, <selling.DeliveryNoteDetail />, <selling.DeliveryNoteNew />),
          doc('/sales-invoices', <selling.SalesInvoiceList />, <selling.SalesInvoiceDetail />, <selling.SalesInvoiceNew />),
          doc('/payment-entries', <payment.PaymentEntryList />, <payment.PaymentEntryDetail />, <payment.PaymentEntryNew />),
          doc('/stock-entries', <stockDocs.StockEntryList />, <stockDocs.StockEntryDetail />, <stockDocs.StockEntryNew />),

          page('/accounts/receivable', <AgingPage kind="receivable" />),
          page('/accounts/payable', <AgingPage kind="payable" />),
          page('/stock/balance', <StockBalancePage />),
          page('/stock/ledger', <StockLedgerPage />),
          page('/reports/sales-register', <RegisterPage kind="sales" />),
          page('/reports/purchase-register', <RegisterPage kind="purchase" />),

          page('/items', <master.ItemsPage />),
          page('/item-groups', <master.ItemGroupsPage />),
          page('/uoms', <master.UomsPage />),
          page('/warehouses', <master.WarehousesPage />),
          page('/customers', <master.CustomersPage />),
          page('/suppliers', <master.SuppliersPage />),
          page('/modes-of-payment', <master.ModesOfPaymentPage />),

          {
            path: 'admin/users',
            handle: { crumb: navItem('/admin/users').label },
            element: (
              <RequirePerm perm="user">
                <Outlet />
              </RequirePerm>
            ),
            children: [
              { index: true, element: <UsersPage /> },
              { path: 'new', handle: { crumb: 'Tạo mới' }, element: <UserCreatePage /> },
              { path: ':id', handle: { crumb: 'Chi tiết' }, element: <UserDetailPage /> },
            ],
          },
          page('/admin/integrity', <IntegrityPage />),

          ...(import.meta.env.DEV ? [{ path: 'dev/theme', handle: { crumb: 'Theme' }, element: <ThemePreviewPage /> }] : []),
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)

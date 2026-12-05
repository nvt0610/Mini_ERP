import type { ReactNode } from 'react'
import { createBrowserRouter, Outlet, type RouteObject } from 'react-router'
import { RequireAuth, RequirePerm } from '@/auth/guards'
import { ComingSoon } from '@/components/erp/ComingSoon'
import { AccountPage } from '@/modules/account/AccountPage'
import { LoginPage } from '@/modules/account/LoginPage'
import { UserDetailPage, UsersPage } from '@/modules/admin/UsersPage'
import * as buying from '@/modules/buying/pages'
import { DashboardPage } from '@/modules/dashboard/DashboardPage'
import * as master from '@/modules/master/pages'
import { NotificationsPage } from '@/modules/notification/NotificationsPage'
import { AgingPage } from '@/modules/payment/AgingPage'
import * as payment from '@/modules/payment/pages'
import { IntegrityPage, RegisterPage } from '@/modules/report/pages'
import * as selling from '@/modules/selling/pages'
import * as stockDocs from '@/modules/stock/doc-pages'
import { StockBalancePage, StockLedgerPage } from '@/modules/stock/pages'
import { AppShell } from './layout/AppShell'
import { AuthLayout } from './layout/AuthLayout'
import { NotFound, RouteError } from './layout/ErrorPages'
import { navItem } from './nav'
import { ThemePreviewPage } from './theme/ThemePreviewPage'

/** Trang đơn: quyền + breadcrumb lấy từ nav.ts. */
function page(path: string, element: ReactNode): RouteObject {
  const it = navItem(path)
  return {
    path: path.slice(1),
    handle: { crumb: it.label },
    element: <RequirePerm perm={it.perm}>{element}</RequirePerm>,
  }
}

/** Chứng từ: list + /new (Phase 2) + /:id. */
function doc(path: string, list: ReactNode, detail: ReactNode, singular: string): RouteObject {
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
          <RequirePerm perm={it.perm}>
            <ComingSoon title={`Tạo ${singular.toLowerCase()}`} />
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

          doc('/purchase-orders', <buying.PurchaseOrderList />, <buying.PurchaseOrderDetail />, 'Đơn mua hàng'),
          doc('/purchase-receipts', <buying.PurchaseReceiptList />, <buying.PurchaseReceiptDetail />, 'Phiếu nhập hàng'),
          doc('/purchase-invoices', <buying.PurchaseInvoiceList />, <buying.PurchaseInvoiceDetail />, 'Hoá đơn mua'),
          doc('/sales-orders', <selling.SalesOrderList />, <selling.SalesOrderDetail />, 'Đơn bán hàng'),
          doc('/delivery-notes', <selling.DeliveryNoteList />, <selling.DeliveryNoteDetail />, 'Phiếu xuất hàng'),
          doc('/sales-invoices', <selling.SalesInvoiceList />, <selling.SalesInvoiceDetail />, 'Hoá đơn bán'),
          doc('/payment-entries', <payment.PaymentEntryList />, <payment.PaymentEntryDetail />, 'Phiếu thu/chi'),
          doc('/stock-entries', <stockDocs.StockEntryList />, <stockDocs.StockEntryDetail />, 'Phiếu kho'),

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
              { path: 'new', handle: { crumb: 'Tạo mới' }, element: <ComingSoon title="Thêm người dùng" /> },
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

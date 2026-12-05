import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Suspense, useState } from 'react'
import { Link, Outlet } from 'react-router'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { PageSkeleton } from '@/components/erp/states'
import { cn } from '@/lib/utils'
import { Breadcrumbs } from './Breadcrumbs'
import { CommandMenu } from './CommandMenu'
import { NotificationBell } from './NotificationBell'
import { SidebarNav } from './SidebarNav'
import { ThemeMenu } from './ThemeMenu'
import { UserMenu } from './UserMenu'

const COLLAPSE_KEY = 'erp.sidebar.collapsed'

function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link to="/" className="flex h-header items-center gap-2 px-4 font-semibold">
      <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-md text-sm">M</span>
      {!collapsed && <span className="truncate">Mini ERP</span>}
    </Link>
  )
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1')
  const [mobileOpen, setMobileOpen] = useState(false)
  const toggle = () => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '0' : '1')
    setCollapsed(!collapsed)
  }

  return (
    <div className="flex min-h-svh">
      <aside
        className={cn(
          'bg-sidebar border-sidebar-border sticky top-0 hidden h-svh shrink-0 flex-col border-r transition-[width] md:flex print:hidden',
          collapsed ? 'w-sidebar-collapsed' : 'w-sidebar',
        )}
      >
        <Brand collapsed={collapsed} />
        <ScrollArea className="flex-1">
          <SidebarNav collapsed={collapsed} />
        </ScrollArea>
        <div className="border-sidebar-border border-t p-2">
          <Button variant="ghost" size="sm" className="w-full" onClick={toggle} aria-label="Thu gọn menu">
            {collapsed ? <PanelLeftOpen /> : <><PanelLeftClose /> Thu gọn</>}
          </Button>
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="bg-sidebar w-sidebar p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Brand />
          <ScrollArea className="h-[calc(100svh-var(--header-h))]">
            <SidebarNav onNavigate={() => setMobileOpen(false)} />
          </ScrollArea>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/80 sticky top-0 z-20 flex h-header items-center gap-2 border-b px-page backdrop-blur print:hidden">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Mở menu">
            <Menu />
          </Button>
          <div className="min-w-0 flex-1">
            <Breadcrumbs />
          </div>
          <CommandMenu />
          <NotificationBell />
          <ThemeMenu />
          <UserMenu />
        </header>
        <main className="mx-auto w-full max-w-content flex-1 px-page py-6 print:max-w-none print:p-0">
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

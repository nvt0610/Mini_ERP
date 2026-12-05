import { Outlet } from 'react-router'
import { ThemeMenu } from './ThemeMenu'

export function AuthLayout() {
  return (
    <div className="bg-muted/40 relative flex min-h-svh items-center justify-center p-4">
      <div className="absolute top-3 right-3">
        <ThemeMenu />
      </div>
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2 text-xl font-semibold">
          <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-lg">M</span>
          Mini ERP
        </div>
        <Outlet />
      </div>
    </div>
  )
}

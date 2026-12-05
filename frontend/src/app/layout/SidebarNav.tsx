import { NavLink } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { cn } from '@/lib/utils'
import { NAV } from '../nav'

export function SidebarNav({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { can } = useAuth()
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.hidden && can(i.perm)) })).filter(
    (g) => g.items.length > 0,
  )
  return (
    <nav className="flex flex-col gap-4 px-2 py-3" aria-label="Menu chính">
      {groups.map((g, gi) => (
        <div key={g.label ?? gi} className="flex flex-col gap-0.5">
          {g.label && !collapsed && (
            <div className="text-sidebar-foreground/60 px-3 pb-1 text-[11px] font-semibold tracking-wider uppercase">
              {g.label}
            </div>
          )}
          {g.label && collapsed && <div className="bg-sidebar-border mx-3 my-1 h-px" />}
          {g.items.map((it) => (
            <NavLink
              key={it.path}
              to={it.path}
              end={it.path === '/'}
              onClick={onNavigate}
              title={collapsed ? it.label : undefined}
              className={({ isActive }) =>
                cn(
                  'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex h-9 items-center gap-3 rounded-md px-3 text-sm transition-colors',
                  isActive && 'bg-sidebar-accent text-sidebar-accent-foreground font-medium',
                  collapsed && 'justify-center px-0',
                )
              }
            >
              <it.icon className="size-4 shrink-0" />
              {!collapsed && <span className="truncate">{it.label}</span>}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

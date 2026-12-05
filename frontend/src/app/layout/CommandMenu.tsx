import { Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command'
import { NAV } from '../nav'

/** Chứng từ có trang /new (khớp doc() trong router.tsx). */
const CREATABLE: Record<string, string> = {
  '/purchase-orders': 'Tạo đơn mua hàng',
  '/purchase-receipts': 'Tạo phiếu nhập hàng',
  '/purchase-invoices': 'Tạo hoá đơn mua',
  '/sales-orders': 'Tạo đơn bán hàng',
  '/delivery-notes': 'Tạo phiếu xuất hàng',
  '/sales-invoices': 'Tạo hoá đơn bán',
  '/payment-entries': 'Tạo phiếu thu/chi',
  '/stock-entries': 'Tạo phiếu kho',
  '/admin/users': 'Thêm người dùng',
}

/** Ctrl+K / ⌘K: nhảy tới trang hoặc tạo nhanh chứng từ, lọc theo quyền. */
export function CommandMenu() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { can } = useAuth()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (to: string) => {
    setOpen(false)
    navigate(to)
  }
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.hidden && can(i.perm)) })).filter(
    (g) => g.items.length > 0,
  )
  const creates = NAV.flatMap((g) => g.items).filter((i) => CREATABLE[i.path] && can(i.perm, 'write'))

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground hidden w-56 justify-start gap-2 font-normal lg:flex"
        onClick={() => setOpen(true)}
      >
        <Search className="size-4" /> Tìm trang…
        <kbd className="bg-muted ml-auto rounded px-1.5 font-mono text-[10px]">Ctrl K</kbd>
      </Button>
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Tìm trang">
        <Search />
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Tìm trang" description="Gõ tên trang hoặc thao tác">
        <CommandInput placeholder="Gõ tên trang, vd. hoá đơn, tồn kho…" />
        <CommandList>
          <CommandEmpty>Không tìm thấy</CommandEmpty>
          {creates.length > 0 && (
            <CommandGroup heading="Tạo nhanh">
              {creates.map((i) => (
                <CommandItem key={`new-${i.path}`} value={CREATABLE[i.path]} onSelect={() => go(`${i.path}/new`)}>
                  <Plus /> {CREATABLE[i.path]}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {groups.map((g, gi) => (
            <CommandGroup key={g.label ?? gi} heading={g.label ?? 'Chung'}>
              {g.items.map((i) => (
                <CommandItem key={i.path} value={`${g.label ?? ''} ${i.label}`} onSelect={() => go(i.path)}>
                  <i.icon /> {i.label}
                  {g.label && <CommandShortcut>{g.label}</CommandShortcut>}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </>
  )
}

import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useTheme } from '../theme/theme-context'
import { THEMES, type ColorMode } from '../theme/themes'

const MODES: { id: ColorMode; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Sáng', icon: Sun },
  { id: 'dark', label: 'Tối', icon: Moon },
  { id: 'system', label: 'Theo hệ thống', icon: Monitor },
]

export function ThemeMenu() {
  const t = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Giao diện">
          <Palette />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>Màu chủ đạo</DropdownMenuLabel>
        <div className="grid grid-cols-6 gap-1.5 px-2 pb-2">
          {THEMES.map((th) => (
            <button
              key={th.id}
              type="button"
              title={th.label}
              aria-label={`Theme ${th.label}`}
              onClick={() => t.set({ theme: th.id })}
              className={cn(
                'flex size-7 items-center justify-center rounded-full ring-offset-2 ring-offset-popover transition',
                t.theme === th.id && 'ring-ring ring-2',
              )}
              // Màu mẫu của chính theme đó — không phải token của theme hiện tại.
              style={{ background: th.swatch }}
            >
              {t.theme === th.id && <Check className="size-3.5 text-white" />}
            </button>
          ))}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Chế độ</DropdownMenuLabel>
        {MODES.map((m) => (
          <DropdownMenuItem key={m.id} onSelect={(e) => (e.preventDefault(), t.set({ mode: m.id }))}>
            <m.icon /> {m.label}
            {t.mode === m.id && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Mật độ bảng</DropdownMenuLabel>
        {(['comfortable', 'compact'] as const).map((d) => (
          <DropdownMenuItem key={d} onSelect={(e) => (e.preventDefault(), t.set({ density: d }))}>
            {d === 'comfortable' ? 'Thoáng' : 'Gọn'}
            {t.density === d && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

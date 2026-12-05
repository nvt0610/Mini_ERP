import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { Tone } from '@/lib/labels'

// Class tĩnh (Tailwind cần thấy nguyên chuỗi). Màu lấy từ --tone-* trong styles/themes.css.
const TONE_CLASS: Record<Tone, string> = {
  neutral: 'bg-tone-neutral-bg text-tone-neutral-fg border-tone-neutral-border',
  info: 'bg-tone-info-bg text-tone-info-fg border-tone-info-border',
  warning: 'bg-tone-warning-bg text-tone-warning-fg border-tone-warning-border',
  success: 'bg-tone-success-bg text-tone-success-fg border-tone-success-border',
  danger: 'bg-tone-danger-bg text-tone-danger-fg border-tone-danger-border',
  purple: 'bg-tone-purple-bg text-tone-purple-fg border-tone-purple-border',
  strong: 'bg-tone-strong-bg text-tone-strong-fg border-tone-strong-border',
}

export function ToneBadge({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASS[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

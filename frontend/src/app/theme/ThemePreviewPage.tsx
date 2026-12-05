import { DOCSTATUS, NOTIFICATION_KIND, STATUS } from '@/lib/labels'
import { DocstatusBadge, LabelBadge, StatusBadge } from '@/components/erp/badges'
import { Money, Progress, Qty } from '@/components/erp/format'
import { PageHeader } from '@/components/erp/PageHeader'
import { ErrorAlert, Section } from '@/components/erp/states'
import { ApiError } from '@/api/errors'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTheme } from './theme-context'
import { THEMES } from './themes'

const TOKENS = ['background', 'foreground', 'card', 'primary', 'secondary', 'muted', 'accent', 'destructive', 'border', 'ring', 'sidebar']
const TONES = ['neutral', 'info', 'warning', 'success', 'danger', 'purple', 'strong']

/** /dev/theme — soát theme: token, badge, nút, input. Chỉ có ở bản dev. */
export function ThemePreviewPage() {
  const t = useTheme()
  return (
    <div className="space-y-(--gap)">
      <PageHeader
        title="Theme"
        description={`Đang dùng: ${THEMES.find((x) => x.id === t.theme)?.label} · ${t.mode} · ${t.density}. Sửa màu ở src/styles/themes.css.`}
      />
      <Section title="Token màu">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {TOKENS.map((k) => (
            <div key={k} className="space-y-1">
              {/* Hiển thị chính biến CSS — trang soát theme nên dùng var() trực tiếp. */}
              <div className="h-12 rounded-md border" style={{ background: `var(--${k})` }} />
              <div className="text-muted-foreground text-xs">--{k}</div>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Tone nghiệp vụ & StatusBadge">
        <div className="mb-4 flex flex-wrap gap-2">
          {TONES.map((tone) => (
            <span key={tone} className="rounded-md border px-2 py-1 text-xs" style={{ background: `var(--tone-${tone}-bg)`, color: `var(--tone-${tone}-fg)`, borderColor: `var(--tone-${tone}-border)` }}>
              {tone}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.keys(STATUS).map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
          {Object.keys(DOCSTATUS).map((d) => (
            <DocstatusBadge key={d} docstatus={Number(d)} />
          ))}
          {Object.values(NOTIFICATION_KIND).map((l) => (
            <LabelBadge key={l.label} value={l} />
          ))}
        </div>
      </Section>
      <Section title="Điều khiển">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Xoá</Button>
          <Button size="sm">Nhỏ</Button>
          <Input placeholder="Ô nhập" className="w-48" />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-6">
          <Money value="1250000.00" />
          <Money value="-50000" />
          <Qty value="12.500" />
          <Progress value="45.5" />
          <Progress value="100" />
        </div>
        <ErrorAlert className="mt-4" error={new ApiError(400, ['Dòng 1: số lượng phải > 0', 'Dòng 2: thiếu kho'])} />
      </Section>
    </div>
  )
}

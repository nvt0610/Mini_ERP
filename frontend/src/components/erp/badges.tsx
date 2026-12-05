import { DOCSTATUS, statusLabel, type ILabel } from '@/lib/labels'
import { ToneBadge } from './Tone'

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const s = statusLabel(status)
  return <ToneBadge tone={s.tone}>{s.label}</ToneBadge>
}

export function DocstatusBadge({ docstatus }: { docstatus: number }) {
  const s = DOCSTATUS[docstatus] ?? { label: String(docstatus), tone: 'neutral' }
  return <ToneBadge tone={s.tone}>{s.label}</ToneBadge>
}

export function LabelBadge({ value }: { value: ILabel | undefined }) {
  return value ? <ToneBadge tone={value.tone}>{value.label}</ToneBadge> : null
}

export function BoolBadge({ value, yes = 'Có', no = 'Không' }: { value: boolean; yes?: string; no?: string }) {
  return <ToneBadge tone={value ? 'success' : 'neutral'}>{value ? yes : no}</ToneBadge>
}

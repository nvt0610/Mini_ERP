import type { S } from '@/api/types'
import { DOCTYPE_ROUTE } from '@/lib/labels'

type N = S['NotificationView']

/** Thông báo → trang đích (Frontend_Pages P03). */
export function notificationTarget(n: N): string | null {
  if (n.ref_doctype === 'Integrity' || n.kind === 'DATA_INTEGRITY') return '/admin/integrity'
  if (n.ref_doctype === 'Bin' && n.ref_id) return `/stock/balance?bin_id=${n.ref_id}`
  if (n.ref_doctype && n.ref_id && DOCTYPE_ROUTE[n.ref_doctype]) return `${DOCTYPE_ROUTE[n.ref_doctype]}/${n.ref_id}`
  return null
}

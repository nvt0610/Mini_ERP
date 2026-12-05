import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Ban, CheckCircle2, FileOutput, Lock, LockOpen, Trash2, Undo2, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { isApiError } from '@/api/errors'
import { invalidateResource, postPath } from '@/api/resource'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '../ConfirmDialog'
import { ReturnDialog } from './ReturnDialog'
import type { AnyDocConfig, IDocBase } from './types'

type Confirm = { title: string; description?: ReactNode; label: string; destructive?: boolean; run: () => Promise<unknown> }

const CLOSED_OR_DONE = ['Completed', 'Closed']

/**
 * Nút theo docstatus + status (skill erp-document-ui mục 3–4). Chỉ hiện khi có quyền ghi;
 * backend vẫn quyết định cuối: 409 → hiện message + refetch.
 */
export function DocActions<T extends IDocBase>({
  config,
  doc,
  dirty,
}: {
  config: AnyDocConfig<T>
  doc: T
  /** Form Draft còn thay đổi chưa lưu → khoá Submit. */
  dirty?: boolean
}) {
  const { can } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const r = config.resource
  const submit = r.useAction!('submit')
  const cancel = r.useAction!('cancel')
  const close = r.useAction!('close')
  const reopen = r.useAction!('reopen')
  const del = r.useRemove!()
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [returnOpen, setReturnOpen] = useState(false)

  const next = useMutation({
    mutationFn: ({ endpoint }: { endpoint: string; to: string; invalidate: string }) =>
      postPath<{ id: string; name: string }>(endpoint),
    onSuccess: async (created, v) => {
      await Promise.all([invalidateResource(qc, v.invalidate), invalidateResource(qc, r.key)])
      toast.success(`Đã tạo nháp ${created.name}`)
      navigate(`${v.to}/${created.id}`)
    },
  })

  if (!can(config.perm, 'write')) return null
  const a = config.actions ?? {}
  const busy = submit.isPending || cancel.isPending || close.isPending || reopen.isPending || del.isPending || next.isPending

  /** Chạy thao tác; lỗi 400/409 → toast message của backend rồi tải lại chứng từ. */
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      toast.success(ok)
    } catch (e) {
      if (isApiError(e) && (e.status === 400 || e.status === 409 || e.status === 404)) {
        toast.error(e.messages.join('\n'))
        void invalidateResource(qc, r.key)
      }
    }
  }

  const buttons: ReactNode[] = []
  if (doc.docstatus === 0) {
    buttons.push(
      <Button
        key="delete"
        variant="outline"
        disabled={busy}
        onClick={() =>
          setConfirm({
            title: `Xoá ${doc.name}?`,
            description: 'Chứng từ nháp sẽ bị xoá hẳn. Số chứng từ đã cấp không dùng lại.',
            label: 'Xoá',
            destructive: true,
            run: () =>
              run(async () => {
                await del.mutateAsync(doc.id)
                navigate(config.path, { replace: true })
              }, `Đã xoá ${doc.name}`),
          })
        }
      >
        <Trash2 /> Xoá
      </Button>,
      <Button
        key="submit"
        disabled={busy || dirty}
        title={dirty ? 'Lưu thay đổi trước khi Submit' : undefined}
        onClick={() =>
          setConfirm({
            title: `Submit ${doc.name}?`,
            description: (a.submitHint?.(doc) ?? 'Sau khi Submit chứng từ không sửa được nữa, chỉ có thể huỷ.'),
            label: 'Submit',
            run: () => run(() => submit.mutateAsync(doc.id), `Đã submit ${doc.name}`),
          })
        }
      >
        <CheckCircle2 /> Submit
      </Button>,
    )
  }

  if (doc.docstatus === 1) {
    for (const n of a.next ?? []) {
      if (!n.show(doc)) continue
      buttons.push(
        <Button
          key={n.label}
          disabled={busy}
          onClick={() => void next.mutateAsync({ endpoint: n.endpoint(doc.id), to: n.to, invalidate: n.invalidate }).catch((e) => {
            if (isApiError(e)) toast.error(e.messages.join('\n'))
          })}
        >
          <FileOutput /> {n.label}
        </Button>,
      )
    }
    if (a.payment && can(a.payment.perm, 'write') && ['Unpaid', 'Partly Paid', 'Overdue'].includes(doc.status ?? '')) {
      const p = a.payment
      buttons.push(
        <Button
          key="payment"
          onClick={() =>
            navigate(`/payment-entries/new?reference_doctype=${encodeURIComponent(p.doctype)}&reference_id=${doc.id}`)
          }
        >
          <Wallet /> {p.label}
        </Button>,
      )
    }
    if (a.makeReturn && !doc.is_return && doc.status !== 'Return Issued') {
      buttons.push(
        <Button key="return" variant="outline" disabled={busy} onClick={() => setReturnOpen(true)}>
          <Undo2 /> Trả hàng
        </Button>,
      )
    }
    if (a.closable && !CLOSED_OR_DONE.includes(doc.status ?? '')) {
      buttons.push(
        <Button
          key="close"
          variant="outline"
          disabled={busy}
          onClick={() =>
            setConfirm({
              title: `Đóng ${doc.name}?`,
              description: 'Phần còn lại sẽ không nhận/giao tiếp nữa. Có thể mở lại sau.',
              label: 'Đóng',
              run: () => run(() => close.mutateAsync(doc.id), `Đã đóng ${doc.name}`),
            })
          }
        >
          <Lock /> Đóng
        </Button>,
      )
    }
    if (a.closable && doc.status === 'Closed') {
      buttons.push(
        <Button key="reopen" variant="outline" disabled={busy} onClick={() => void run(() => reopen.mutateAsync(doc.id), `Đã mở lại ${doc.name}`)}>
          <LockOpen /> Mở lại
        </Button>,
      )
    }
    // Backend cho huỷ cả khi Closed (chỉ cần không còn chứng từ sau) — skill erp-document-ui mục 3.
    {
      buttons.push(
        <Button
          key="cancel"
          variant="outline"
          className="text-tone-danger-fg"
          disabled={busy}
          onClick={() =>
            setConfirm({
              title: `Huỷ ${doc.name}?`,
              description: 'Chứng từ chuyển sang Đã huỷ và đảo các bút toán kho/công nợ. Không huỷ được nếu còn chứng từ sau đang hiệu lực.',
              label: 'Huỷ chứng từ',
              destructive: true,
              run: () => run(() => cancel.mutateAsync(doc.id), `Đã huỷ ${doc.name}`),
            })
          }
        >
          <Ban /> Huỷ chứng từ
        </Button>,
      )
    }
  }

  return (
    <>
      {buttons}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title}
        description={confirm?.description}
        confirmLabel={confirm?.label}
        destructive={confirm?.destructive}
        onConfirm={() => void confirm?.run()}
      />
      {a.makeReturn && returnOpen && (
        <ReturnDialog config={config} doc={doc} open={returnOpen} onOpenChange={setReturnOpen} />
      )}
    </>
  )
}

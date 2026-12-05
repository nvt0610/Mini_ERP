import { ArrowLeft, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { isApiError } from '@/api/errors'
import { NotFound } from '@/app/layout/ErrorPages'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { DocstatusBadge, StatusBadge } from '../badges'
import { DataTable } from '../DataTable'
import { PageHeader } from '../PageHeader'
import { ErrorAlert, FieldGrid, PageSkeleton, Section } from '../states'
import { Connections } from './Connections'
import { DocActions } from './DocActions'
import { DocForm } from './DocForm'
import type { AnyDocConfig, IDocBase, IDocConfig } from './types'

/**
 * Một route `/:id` cho mọi trạng thái: Draft (có quyền ghi, sửa được) → form;
 * còn lại → xem chỉ đọc. Thanh nút theo docstatus/status ở header.
 */
export function DocDetail<T extends IDocBase, TItem>({ config }: { config: IDocConfig<T, TItem> }) {
  const { id } = useParams()
  const { can } = useAuth()
  const doc = config.resource.useOne(id)
  const conn = config.resource.useConnections?.(config.connections ? id : undefined)
  const [dirty, setDirty] = useState(false)

  if (doc.isLoading) return <PageSkeleton />
  if (isApiError(doc.error) && doc.error.status === 404) return <NotFound />
  if (doc.error || !doc.data) return <ErrorAlert error={doc.error} onRetry={() => doc.refetch()} />
  const d = doc.data
  const cfg = config as AnyDocConfig<T>

  const editing =
    d.docstatus === 0 &&
    can(config.perm, 'write') &&
    (config.editable?.(d) ?? true) &&
    (!!config.form || !!config.FormComponent)
  const Form = config.FormComponent

  return (
    <div className="space-y-(--gap)">
      {config.print && (
        <div className="hidden border-b pb-3 print:block">
          <div className="text-sm font-semibold">Mini ERP</div>
          <div className="mt-2 text-center text-xl font-bold uppercase">{config.print.title}</div>
        </div>
      )}
      <PageHeader
        title={d.name}
        description={config.singular}
        badge={d.status ? <StatusBadge status={d.status} /> : <DocstatusBadge docstatus={d.docstatus} />}
        actions={
          <>
            <Button asChild variant="ghost">
              <Link to={config.path}>
                <ArrowLeft /> Danh sách
              </Link>
            </Button>
            {config.print && d.docstatus === 1 && (
              <Button variant="outline" onClick={() => window.print()}>
                <Printer /> In
              </Button>
            )}
            <DocActions config={cfg} doc={d} dirty={editing && dirty} />
          </>
        }
      />
      {editing ? (
        // key = id: đổi chứng từ thì dựng lại form với giá trị mới.
        Form ? (
          <Form key={d.id} doc={d} onDirtyChange={setDirty} />
        ) : (
          <DocForm key={d.id} config={cfg} doc={d} onDirtyChange={setDirty} />
        )
      ) : (
        <>
          <Section>
            <FieldGrid fields={config.fields(d)} />
          </Section>
          {config.items && config.itemColumns && (
            <Section title="Dòng hàng">
              <DataTable columns={config.itemColumns} data={config.items(d)} />
            </Section>
          )}
        </>
      )}
      {config.connections && conn && (
        <div className="print:hidden">
          <Connections data={conn.data} isLoading={conn.isLoading} />
        </div>
      )}
    </div>
  )
}

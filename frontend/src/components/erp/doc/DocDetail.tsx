import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { isApiError } from '@/api/errors'
import { NotFound } from '@/app/layout/ErrorPages'
import { Button } from '@/components/ui/button'
import { DocstatusBadge, StatusBadge } from '../badges'
import { DataTable } from '../DataTable'
import { PageHeader } from '../PageHeader'
import { ErrorAlert, FieldGrid, PageSkeleton, Section } from '../states'
import { Connections } from './Connections'
import type { IDocBase, IDocConfig } from './types'

/** Phase 1: chi tiết chỉ đọc. Phase 2 thêm DocForm (Draft) + DocToolbar. */
export function DocDetail<T extends IDocBase, TItem>({ config }: { config: IDocConfig<T, TItem> }) {
  const { id } = useParams()
  const doc = config.resource.useOne(id)
  const conn = config.resource.useConnections?.(config.connections ? id : undefined)

  if (doc.isLoading) return <PageSkeleton />
  if (isApiError(doc.error) && doc.error.status === 404) return <NotFound />
  if (doc.error || !doc.data) return <ErrorAlert error={doc.error} onRetry={() => doc.refetch()} />
  const d = doc.data

  return (
    <div className="space-y-(--gap)">
      <PageHeader
        title={d.name}
        description={config.singular}
        badge={d.status ? <StatusBadge status={d.status} /> : <DocstatusBadge docstatus={d.docstatus} />}
        actions={
          <Button asChild variant="outline">
            <Link to={config.path}>
              <ArrowLeft /> Danh sách
            </Link>
          </Button>
        }
      />
      <Section>
        <FieldGrid fields={config.fields(d)} />
      </Section>
      {config.items && config.itemColumns && (
        <Section title="Dòng hàng">
          <DataTable columns={config.itemColumns} data={config.items(d)} />
        </Section>
      )}
      {config.connections && conn && <Connections data={conn.data} isLoading={conn.isLoading} />}
    </div>
  )
}

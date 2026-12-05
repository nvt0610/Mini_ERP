import { Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { str, useUrlQuery } from '@/hooks/use-url-query'
import { DOCSTATUS, statusLabel } from '@/lib/labels'
import { DataTable } from '../DataTable'
import { ClearFilters, DateRangeFilter, FilterBar, MultiSelectFilter, SearchFilter, SelectFilter } from '../filters'
import { LinkSelect } from '../LinkSelect'
import { PageHeader } from '../PageHeader'
import type { IDocBase, IDocConfig } from './types'

const ARRAYS = ['status']

export function DocList<T extends IDocBase, TItem>({ config }: { config: IDocConfig<T, TItem> }) {
  const { can } = useAuth()
  const navigate = useNavigate()
  const { query, page, pageSize, set } = useUrlQuery({ arrays: ARRAYS })
  const tabs = config.tabs ? { ...config.tabs, items: config.tabs.items.filter((t) => !t.perm || can(t.perm)) } : undefined
  const tabValue = tabs ? (str(query[tabs.key]) ?? tabs.items[0]?.value) : undefined

  const apiQuery = {
    ...query,
    page,
    page_size: pageSize,
    docstatus: query.docstatus !== undefined ? Number(query.docstatus) : undefined,
    ...(tabs ? { [tabs.key]: tabValue } : {}),
  }
  const list = config.resource.useList(apiQuery)
  const hasFilter = Object.keys(query).some((k) => !['page', 'page_size', tabs?.key].includes(k))

  return (
    <>
      <PageHeader
        title={config.title}
        actions={
          can(config.perm, 'write') && (
            <Button asChild>
              <Link to={`${config.path}/new`}>
                <Plus /> Tạo {config.singular.toLowerCase()}
              </Link>
            </Button>
          )
        }
      />
      {tabs && (
        <Tabs value={tabValue ?? '__none__'} onValueChange={(v) => set({ [tabs.key]: v })} className="mb-3">
          <TabsList>
            {tabs.items.map((t) => (
              <TabsTrigger key={t.label} value={t.value ?? '__none__'}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <FilterBar>
        <SearchFilter value={str(query.q)} onChange={(q) => set({ q })} placeholder="Tìm số chứng từ…" />
        {config.party && (
          <LinkSelect
            source={config.party.source}
            value={str(query[config.party.key])}
            onChange={(id) => set({ [config.party!.key]: id })}
            placeholder={config.party.label}
          />
        )}
        <SelectFilter
          placeholder="Trạng thái duyệt"
          value={str(query.docstatus)}
          onChange={(docstatus) => set({ docstatus })}
          options={Object.entries(DOCSTATUS).map(([value, l]) => ({ value, label: l.label }))}
        />
        {config.statuses && (
          <MultiSelectFilter
            placeholder="Tình trạng"
            value={query.status as string[] | undefined}
            onChange={(status) => set({ status })}
            options={config.statuses.map((s) => ({ value: s, label: statusLabel(s).label }))}
          />
        )}
        <DateRangeFilter from={str(query.from_date)} to={str(query.to_date)} onChange={set} />
        {config.extraFilters?.(query, set)}
        <ClearFilters
          show={hasFilter}
          onClick={() => set(Object.fromEntries(Object.keys(query).filter((k) => k !== tabs?.key).map((k) => [k, undefined])))}
        />
      </FilterBar>
      <DataTable
        columns={config.columns}
        data={list.data?.data}
        isLoading={list.isLoading}
        isFetching={list.isFetching}
        error={list.error}
        onRetry={() => list.refetch()}
        onRowClick={(row) => navigate(`${config.path}/${row.id}`)}
        pagination={{ page, pageSize, total: list.data?.total ?? 0, onChange: set }}
      />
    </>
  )
}

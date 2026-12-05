import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { client, unwrap } from '@/api/client'
import { cleanQuery, resource } from '@/api/resource'
import type { ListQuery, S } from '@/api/types'

export const stockEntries = resource<S['StockEntryView'], ListQuery<'/api/stock-entries'>, S['StockEntryDto']>(
  '/api/stock-entries',
  { key: 'stock-entries', update: 'PUT' },
)

export type BalanceQuery = ListQuery<'/api/stock/balance'>
export type LedgerQuery = ListQuery<'/api/stock/ledger'>

export function useStockBalance(q: BalanceQuery, enabled = true) {
  return useQuery({
    queryKey: ['stock-balance', cleanQuery(q)],
    queryFn: () => unwrap(client.GET('/api/stock/balance', { params: { query: q } })),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useStockLedger(q: LedgerQuery) {
  return useQuery({
    queryKey: ['stock-ledger', cleanQuery(q)],
    queryFn: () => unwrap(client.GET('/api/stock/ledger', { params: { query: q } })),
    placeholderData: keepPreviousData,
  })
}

import { useQuery } from '@tanstack/react-query'
import { client, unwrap } from '@/api/client'
import { resource } from '@/api/resource'
import type { ListQuery, S } from '@/api/types'

export const paymentEntries = resource<S['PaymentEntryView'], ListQuery<'/api/payment-entries'>, S['PaymentEntryDto']>(
  '/api/payment-entries',
  { key: 'payment-entries', update: 'PUT' },
)

export function useReceivable(party_id?: string, enabled = true) {
  return useQuery({
    queryKey: ['receivable', party_id ?? null],
    queryFn: () => unwrap(client.GET('/api/accounts/receivable', { params: { query: { party_id } } })),
    enabled,
  })
}

export function usePayable(party_id?: string, enabled = true) {
  return useQuery({
    queryKey: ['payable', party_id ?? null],
    queryFn: () => unwrap(client.GET('/api/accounts/payable', { params: { query: { party_id } } })),
    enabled,
  })
}

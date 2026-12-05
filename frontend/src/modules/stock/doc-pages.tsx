import { DocDetail } from '@/components/erp/doc/DocDetail'
import { DocList } from '@/components/erp/doc/DocList'
import { steConfig } from './configs'

export const StockEntryList = () => <DocList config={steConfig} />
export const StockEntryDetail = () => <DocDetail config={steConfig} />

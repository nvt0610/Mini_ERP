import { DocDetail } from '@/components/erp/doc/DocDetail'
import { DocList } from '@/components/erp/doc/DocList'
import { DocNew } from '@/components/erp/doc/DocForm'
import { steConfig } from './configs'

export const StockEntryList = () => <DocList config={steConfig} />
export const StockEntryDetail = () => <DocDetail config={steConfig} />
export const StockEntryNew = () => <DocNew config={steConfig} />

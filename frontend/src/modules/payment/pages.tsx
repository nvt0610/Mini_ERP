import { DocDetail } from '@/components/erp/doc/DocDetail'
import { DocList } from '@/components/erp/doc/DocList'
import { DocNew } from '@/components/erp/doc/DocForm'
import { peConfig } from './configs'

export const PaymentEntryList = () => <DocList config={peConfig} />
export const PaymentEntryDetail = () => <DocDetail config={peConfig} />
export const PaymentEntryNew = () => <DocNew config={peConfig} />

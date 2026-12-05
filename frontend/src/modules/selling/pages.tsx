import { DocDetail } from '@/components/erp/doc/DocDetail'
import { DocList } from '@/components/erp/doc/DocList'
import { DocNew } from '@/components/erp/doc/DocForm'
import { dnConfig, sinvConfig, soConfig } from './configs'

export const SalesOrderList = () => <DocList config={soConfig} />
export const SalesOrderDetail = () => <DocDetail config={soConfig} />
export const DeliveryNoteList = () => <DocList config={dnConfig} />
export const DeliveryNoteDetail = () => <DocDetail config={dnConfig} />
export const SalesInvoiceList = () => <DocList config={sinvConfig} />
export const SalesInvoiceDetail = () => <DocDetail config={sinvConfig} />
export const SalesOrderNew = () => <DocNew config={soConfig} />
export const DeliveryNoteNew = () => <DocNew config={dnConfig} />
export const SalesInvoiceNew = () => <DocNew config={sinvConfig} />

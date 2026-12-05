import { DocDetail } from '@/components/erp/doc/DocDetail'
import { DocList } from '@/components/erp/doc/DocList'
import { DocNew } from '@/components/erp/doc/DocForm'
import { pinvConfig, poConfig, prConfig } from './configs'

export const PurchaseOrderList = () => <DocList config={poConfig} />
export const PurchaseOrderDetail = () => <DocDetail config={poConfig} />
export const PurchaseReceiptList = () => <DocList config={prConfig} />
export const PurchaseReceiptDetail = () => <DocDetail config={prConfig} />
export const PurchaseInvoiceList = () => <DocList config={pinvConfig} />
export const PurchaseInvoiceDetail = () => <DocDetail config={pinvConfig} />
export const PurchaseOrderNew = () => <DocNew config={poConfig} />
export const PurchaseReceiptNew = () => <DocNew config={prConfig} />
export const PurchaseInvoiceNew = () => <DocNew config={pinvConfig} />

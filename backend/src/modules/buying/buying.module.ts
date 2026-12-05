import { DocumentConnectionsService } from '../../common/document/connections.service';
import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import {
  PurchaseInvoiceController,
  PurchaseOrderController,
  PurchaseReceiptController,
} from './buying.controllers';
import { PurchaseInvoiceService } from './purchase-invoice/purchase-invoice.service';
import { PurchaseOrderService } from './purchase-order/purchase-order.service';
import { PurchaseReceiptService } from './purchase-receipt/purchase-receipt.service';

/** Buying — Procure to Pay: PO → PR (kho +) → PINV (phải trả +) (Overview 5.5). */
@Module({
  imports: [StockModule],
  controllers: [
    PurchaseOrderController,
    PurchaseReceiptController,
    PurchaseInvoiceController,
  ],
  providers: [
    PurchaseOrderService,
    PurchaseReceiptService,
    PurchaseInvoiceService,
    DocumentConnectionsService,
  ],
})
export class BuyingModule {}

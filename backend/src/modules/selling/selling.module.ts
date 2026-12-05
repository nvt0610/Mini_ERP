import { DocumentConnectionsService } from '../../common/document/connections.service';
import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import {
  SalesInvoiceController,
  SalesOrderController,
  DeliveryNoteController,
} from './selling.controllers';
import { SalesInvoiceService } from './sales-invoice/sales-invoice.service';
import { SalesOrderService } from './sales-order/sales-order.service';
import { DeliveryNoteService } from './delivery-note/delivery-note.service';

/** Selling — Order to Cash: SO → DN (kho −) → SINV (phải thu +) (Overview 5.6). */
@Module({
  imports: [StockModule],
  controllers: [
    SalesOrderController,
    DeliveryNoteController,
    SalesInvoiceController,
  ],
  providers: [
    SalesOrderService,
    DeliveryNoteService,
    SalesInvoiceService,
    DocumentConnectionsService,
  ],
})
export class SellingModule {}

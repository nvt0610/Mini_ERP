import { DocumentConnectionsService } from '../../common/document/connections.service';
import { Module } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import {
  AccountsController,
  PaymentEntryController,
} from './payment.controllers';
import { PaymentEntryService } from './payment-entry.service';

/** Payment (Overview 5.7) + công nợ phải thu/phải trả (5.9). */
@Module({
  controllers: [PaymentEntryController, AccountsController],
  providers: [PaymentEntryService, AccountsService, DocumentConnectionsService],
  exports: [AccountsService],
})
export class PaymentModule {}

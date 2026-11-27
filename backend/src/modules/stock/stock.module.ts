import { Module } from '@nestjs/common';
import { StockEntryController } from './stock-entry/stock-entry.controller';
import { StockEntryService } from './stock-entry/stock-entry.service';
import { StockLedgerService } from './stock-ledger.service';
import { StockReportController } from './stock-report.controller';

/** Kho (Overview 5.4). StockLedgerService export cho Buying (PR) và Selling (DN). */
@Module({
  controllers: [StockEntryController, StockReportController],
  providers: [StockLedgerService, StockEntryService],
  exports: [StockLedgerService],
})
export class StockModule {}

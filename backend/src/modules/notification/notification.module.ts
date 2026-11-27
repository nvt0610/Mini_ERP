import { Global, Module } from '@nestjs/common';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { StockAlertService } from './stock-alert.service';

/** Thông báo in-app + job cảnh báo tồn thấp (Overview 5.8). */
@Global()
@Module({
  controllers: [NotificationController],
  providers: [NotificationService, StockAlertService],
  exports: [NotificationService],
})
export class NotificationModule {}

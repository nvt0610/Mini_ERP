import { Module } from '@nestjs/common';
import { RegisterService } from './register.service';
import { ReportController } from './report.controller';

/** Báo cáo đọc từ PostgreSQL View (Overview 5.9). */
@Module({
  controllers: [ReportController],
  providers: [RegisterService],
})
export class ReportModule {}

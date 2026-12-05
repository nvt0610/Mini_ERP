import { Module } from '@nestjs/common';
import { IntegrityService } from './integrity.service';
import { RegisterService } from './register.service';
import { ReportController } from './report.controller';

/** Báo cáo đọc từ PostgreSQL View (Overview 5.9). */
@Module({
  controllers: [ReportController],
  providers: [RegisterService, IntegrityService],
})
export class ReportModule {}

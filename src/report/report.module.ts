import { Module } from '@nestjs/common';
import { ReportCsvService } from './report-csv.service.js';

@Module({
  providers: [ReportCsvService],
})
export class ReportModule {}

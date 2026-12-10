import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { GeofenceModule } from './geofence/geofence.module.js';
import { ReportModule } from './report/report.module.js';
import { TelemetryModule } from './telemetry/telemetry.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(),
    GeofenceModule,
    ReportModule,
    TelemetryModule,
  ],
})
export class AppModule {}

import { Controller } from '@nestjs/common';
import {
  Ctx,
  EventPattern,
  type KafkaContext,
  Payload,
} from '@nestjs/microservices';
import { TelemetryService } from './telemetry.service.js';

@Controller()
export class TelemetryController {
  constructor(private readonly telemetryService: TelemetryService) {}

  @EventPattern('new-location-received')
  handleLocationUpdates(
    @Payload() payload: unknown,
    @Ctx() context: unknown,
  ): void {
    const rawTimestamp = (context as KafkaContext).getMessage()?.timestamp;
    const parsedTimestamp =
      rawTimestamp !== undefined ? Number.parseFloat(rawTimestamp) : Number.NaN;
    const eventTimestampMs = Number.isFinite(parsedTimestamp)
      ? parsedTimestamp
      : undefined;

    this.telemetryService.processLocation(payload, eventTimestampMs);
  }
}

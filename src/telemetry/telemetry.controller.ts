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
    const eventTimestampMs = this.extractEventTimestampMs(context);
    this.telemetryService.processLocation(payload, eventTimestampMs);
  }

  private extractEventTimestampMs(context: unknown): number | undefined {
    if (
      typeof context !== 'object' ||
      !context ||
      typeof (context as Partial<KafkaContext>).getMessage !== 'function'
    ) {
      return undefined;
    }

    const rawTimestamp = (context as KafkaContext).getMessage()?.timestamp;
    if (typeof rawTimestamp !== 'string') {
      return undefined;
    }

    const trimmed = rawTimestamp.trim();
    if (!/^\d+$/.test(trimmed)) {
      return undefined;
    }

    const parsedTimestamp = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(parsedTimestamp) ? parsedTimestamp : undefined;
  }
}

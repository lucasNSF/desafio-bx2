import { Injectable, Logger } from '@nestjs/common';
import { GeofenceService } from '../geofence/geofence.service.js';
import { telemetryDataSchema } from './telemetry-data.type.js';

@Injectable()
export class TelemetryService {
  private readonly logger = new Logger(TelemetryService.name);

  constructor(private readonly geofenceService: GeofenceService) {}

  processLocation(rawPayload: unknown, eventTimestampMs?: number): void {
    const parsed = telemetryDataSchema.safeParse(rawPayload);

    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ');

      this.logger.warn(`Skipping invalid telemetry payload: ${issues}`);
      return;
    }

    const data = parsed.data;

    this.logger.log(
      `Location received | identifier=${data.identifier} device_id=${data.device_id} plate=${data.plate} lat=${data.latitude} lng=${data.longitude}`,
    );

    try {
      this.geofenceService.evaluateLocation(data, eventTimestampMs);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to evaluate telemetry for device_id=${data.device_id} identifier=${data.identifier}: ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}

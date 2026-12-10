import type { GeofenceTransitionType } from '../geofence/geofence.types.js';
import type { TelemetryData } from '../telemetry/telemetry-data.type.js';

export const REPORT_CSV_APPEND_EVENT = 'report.csv.append' as const;

export class ReportCsvAppendEvent {
  constructor(
    public readonly timestamp: string,
    public readonly deviceId: TelemetryData['device_id'],
    public readonly plate: TelemetryData['plate'],
    public readonly zoneIdentifier: string,
    public readonly areaName: string,
    public readonly transition: GeofenceTransitionType,
    public readonly durationSeconds: number,
    public readonly latitude: TelemetryData['latitude'],
    public readonly longitude: TelemetryData['longitude'],
  ) {}
}

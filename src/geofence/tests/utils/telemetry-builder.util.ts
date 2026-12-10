import type { TelemetryData } from '../../../telemetry/telemetry-data.type.js';
import { OUTSIDE_SHP_001 } from '../mocks/geofence-geojson.mock.js';

export function buildTelemetry(
  overrides: Partial<TelemetryData> = {},
): TelemetryData {
  return {
    code: '1928372',
    identifier: 'SHP-001',
    device_id: 101,
    plate: 'SHP-0001',
    group_name: 'PARCEIROS_SHOPPINGS',
    device_type: 'car',
    group_id: 50,
    latitude: OUTSIDE_SHP_001.latitude,
    longitude: OUTSIDE_SHP_001.longitude,
    type: 'TRACKER',
    ...overrides,
  };
}

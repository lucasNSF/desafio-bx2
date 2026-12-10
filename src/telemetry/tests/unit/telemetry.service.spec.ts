import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { GeofenceService } from '../../../geofence/geofence.service.js';
import { buildTelemetry } from '../../../geofence/tests/utils/telemetry-builder.util.js';
import { TelemetryService } from '../../telemetry.service.js';

describe(TelemetryService.name, () => {
  let service: TelemetryService;
  let geofenceService: MockProxy<GeofenceService>;

  beforeEach(async () => {
    geofenceService = mock<GeofenceService>();

    const moduleRef = await Test.createTestingModule({
      providers: [
        TelemetryService,
        { provide: GeofenceService, useValue: geofenceService },
      ],
    }).compile();

    service = moduleRef.get(TelemetryService);
  });

  it('forwards valid telemetry payloads and eventTimestampMs to GeofenceService', () => {
    const payload = buildTelemetry();
    const eventTimestampMs = 1796860800000;

    service.processLocation(payload, eventTimestampMs);

    expect(geofenceService.evaluateLocation).toHaveBeenCalledTimes(1);
    expect(geofenceService.evaluateLocation).toHaveBeenCalledWith(
      payload,
      eventTimestampMs,
    );
  });

  it('skips null or non-object payloads without calling GeofenceService', () => {
    service.processLocation(null);
    service.processLocation(undefined);
    service.processLocation('invalid');

    expect(geofenceService.evaluateLocation).not.toHaveBeenCalled();
  });

  it('skips payloads with out-of-range or non-finite coordinates', () => {
    service.processLocation(buildTelemetry({ latitude: 95 }));
    service.processLocation(buildTelemetry({ longitude: -185 }));
    service.processLocation(buildTelemetry({ latitude: Number.NaN }));
    service.processLocation(buildTelemetry({ identifier: '   ' }));

    expect(geofenceService.evaluateLocation).not.toHaveBeenCalled();
  });

  it('catches and logs errors thrown by GeofenceService without crashing', () => {
    geofenceService.evaluateLocation.mockImplementationOnce(() => {
      throw new Error('Unexpected spatial error');
    });

    expect(() => service.processLocation(buildTelemetry())).not.toThrow();
  });
});

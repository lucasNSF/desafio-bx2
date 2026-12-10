import { readFile } from 'node:fs/promises';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mock, MockProxy } from 'vitest-mock-extended';
import {
  REPORT_CSV_APPEND_EVENT,
  ReportCsvAppendEvent,
} from '../../../report/report.events.js';
import { InvalidGeofenceDataError } from '../../geofence.errors.js';
import { GeofenceService } from '../../geofence.service.js';
import { GeofenceTransitionType } from '../../geofence.types.js';
import {
  BOUNDARY_SHP_001,
  INSIDE_MULTI_SECOND_POLY,
  INSIDE_SHP_001,
  INSIDE_SHP_002_ONLY,
  OUTSIDE_SHP_001,
  VALID_GEOJSON,
} from '../mocks/geofence-geojson.mock.js';
import { buildTelemetry } from '../utils/telemetry-builder.util.js';

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
}));

describe(GeofenceService.name, () => {
  let service: GeofenceService;
  let configService: MockProxy<ConfigService>;
  let eventEmitter: MockProxy<EventEmitter2>;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T00:00:00.000Z'));

    configService = mock<ConfigService>();
    vi.mocked(configService.get).mockReturnValue('./data/config_areas.geojson');

    eventEmitter = mock<EventEmitter2>();

    vi.mocked(readFile).mockResolvedValue(VALID_GEOJSON);

    const moduleRef = await Test.createTestingModule({
      providers: [
        GeofenceService,
        { provide: ConfigService, useValue: configService },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = moduleRef.get(GeofenceService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('onModuleInit (GeoJSON loading & validation)', () => {
    it('loads valid Polygon and MultiPolygon features from GEOFENCE_DATA_PATH', async () => {
      await service.onModuleInit();

      expect(configService.get).toHaveBeenCalledWith(
        'GEOFENCE_DATA_PATH',
        './data/config_areas.geojson',
      );
      expect(readFile).toHaveBeenCalledTimes(1);

      service.evaluateLocation(
        buildTelemetry({
          identifier: 'SHP-001',
          device_id: 101,
          ...OUTSIDE_SHP_001,
        }),
      );

      vi.advanceTimersByTime(1000);

      service.evaluateLocation(
        buildTelemetry({
          identifier: 'SHP-001',
          device_id: 101,
          ...INSIDE_SHP_001,
        }),
      );

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
    });

    it('throws InvalidGeofenceDataError when JSON is not a FeatureCollection', async () => {
      vi.mocked(readFile).mockResolvedValueOnce(
        JSON.stringify({ type: 'Feature', geometry: null }),
      );

      await expect(service.onModuleInit()).rejects.toThrow(
        InvalidGeofenceDataError,
      );
    });

    it('throws InvalidGeofenceDataError when features is not an array', async () => {
      vi.mocked(readFile).mockResolvedValueOnce(
        JSON.stringify({ type: 'FeatureCollection', features: {} }),
      );

      await expect(service.onModuleInit()).rejects.toThrow(
        InvalidGeofenceDataError,
      );
    });

    it('throws InvalidGeofenceDataError when JSON syntax is malformed', async () => {
      vi.mocked(readFile).mockResolvedValueOnce('{ invalid json');

      await expect(service.onModuleInit()).rejects.toThrow(
        InvalidGeofenceDataError,
      );
    });

    it('propagates error when GeoJSON file cannot be read', async () => {
      vi.mocked(readFile).mockRejectedValueOnce(
        new Error('ENOENT: no such file'),
      );

      await expect(service.onModuleInit()).rejects.toThrow('ENOENT');
    });

    it('skips non-polygon features and features missing identifier or area_name', async () => {
      vi.mocked(readFile).mockResolvedValueOnce(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { identifier: 'PT-1', area_name: 'Point Area' },
              geometry: { type: 'Point', coordinates: [-38.46, -12.98] },
            },
            {
              type: 'Feature',
              properties: { identifier: '', area_name: 'Missing ID' },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-38.46, -12.98],
                    [-38.45, -12.98],
                    [-38.45, -12.97],
                    [-38.46, -12.97],
                    [-38.46, -12.98],
                  ],
                ],
              },
            },
            {
              type: 'Feature',
              properties: {
                identifier: 'VALID-1',
                area_name: 'Valid Fallback Zone',
              },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-38.46, -12.98],
                    [-38.45, -12.98],
                    [-38.45, -12.97],
                    [-38.46, -12.97],
                    [-38.46, -12.98],
                  ],
                ],
              },
            },
          ],
        }),
      );

      await service.onModuleInit();
      service.evaluateLocation(buildTelemetry({ identifier: 'PT-1' }));

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('throws InvalidGeofenceDataError when no valid geofence zones are loaded', async () => {
      vi.mocked(readFile).mockResolvedValueOnce(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { identifier: 'UNCLOSED', area_name: 'Unclosed' },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-38.46, -12.98],
                    [-38.45, -12.98],
                    [-38.45, -12.97],
                    [-38.46, -12.97],
                  ],
                ],
              },
            },
            {
              type: 'Feature',
              properties: {
                identifier: 'OUT-OF-BOUNDS',
                area_name: 'Invalid WGS84',
              },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-190, -12.98],
                    [-38.45, -12.98],
                    [-38.45, -12.97],
                    [-190, -12.98],
                  ],
                ],
              },
            },
          ],
        }),
      );

      await expect(service.onModuleInit()).rejects.toThrow(
        InvalidGeofenceDataError,
      );
    });

    it('overwrites duplicate zone identifiers with a warning', async () => {
      vi.mocked(readFile).mockResolvedValueOnce(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {
                identifier: 'SHP-DUP',
                area_name: 'First Name',
              },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-38.466682, -12.987768],
                    [-38.455036, -12.987768],
                    [-38.455036, -12.978328],
                    [-38.466682, -12.978328],
                    [-38.466682, -12.987768],
                  ],
                ],
              },
            },
            {
              type: 'Feature',
              properties: {
                identifier: 'SHP-DUP',
                area_name: 'Second Name',
              },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-38.466682, -12.987768],
                    [-38.455036, -12.987768],
                    [-38.455036, -12.978328],
                    [-38.466682, -12.978328],
                    [-38.466682, -12.987768],
                  ],
                ],
              },
            },
          ],
        }),
      );

      await service.onModuleInit();

      service.evaluateLocation(
        buildTelemetry({ identifier: 'SHP-DUP', ...OUTSIDE_SHP_001 }),
      );
      vi.advanceTimersByTime(1000);
      service.evaluateLocation(
        buildTelemetry({ identifier: 'SHP-DUP', ...INSIDE_SHP_001 }),
      );

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
      const [, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];
      expect(payload.areaName).toBe('Second Name');
    });
  });

  describe('evaluateLocation (zone lookup & state machine)', () => {
    beforeEach(async () => {
      await service.onModuleInit();
    });

    it('does not emit when data.identifier has no configured zone', () => {
      service.evaluateLocation(
        buildTelemetry({ identifier: 'UNKNOWN-ZONE', ...INSIDE_SHP_001 }),
      );

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('evaluates only the designated zone and ignores other overlapping/adjacent zones', () => {
      service.evaluateLocation(
        buildTelemetry({
          identifier: 'SHP-001',
          device_id: 101,
          ...INSIDE_SHP_002_ONLY,
        }),
      );

      vi.advanceTimersByTime(3000);

      service.evaluateLocation(
        buildTelemetry({
          identifier: 'SHP-001',
          device_id: 101,
          ...INSIDE_SHP_002_ONLY,
        }),
      );

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('records initial state on first message (outside) without emitting', () => {
      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001));

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('records initial state on first message (inside) without emitting', () => {
      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001));

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('does not emit when state remains unchanged and preserves original lastTransitionAt', () => {
      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001));

      vi.advanceTimersByTime(4000);

      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001));

      expect(eventEmitter.emit).not.toHaveBeenCalled();

      vi.advanceTimersByTime(2500);

      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001));

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);

      const [, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];

      expect(payload.durationSeconds).toBe(6.5);
    });

    it('does not emit when staying INSIDE and preserves original lastTransitionAt until EXIT', () => {
      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001));

      vi.advanceTimersByTime(4000);

      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001));

      expect(eventEmitter.emit).not.toHaveBeenCalled();

      vi.advanceTimersByTime(2500);

      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001));

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);

      const [, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];

      expect(payload.transition).toBe(GeofenceTransitionType.EXIT);
      expect(payload.durationSeconds).toBe(6.5);
    });

    it('emits ENTER with accurate durationSeconds when transitioning OUTSIDE -> INSIDE', () => {
      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001));

      vi.advanceTimersByTime(5250);
      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001));

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
      const [eventName, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];

      expect(eventName).toBe(REPORT_CSV_APPEND_EVENT);
      expect(payload).toBeInstanceOf(ReportCsvAppendEvent);
      expect(payload).toMatchObject({
        deviceId: 101,
        plate: 'SHP-0001',
        zoneIdentifier: 'SHP-001',
        areaName: 'Shopping da Bahia',
        transition: GeofenceTransitionType.ENTER,
        durationSeconds: 5.25,
        latitude: INSIDE_SHP_001.latitude,
        longitude: INSIDE_SHP_001.longitude,
        timestamp: '2026-12-10T00:00:05.250Z',
      });
    });

    it('emits EXIT with accurate durationSeconds when transitioning INSIDE -> OUTSIDE', () => {
      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001));

      vi.advanceTimersByTime(10500);
      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001));

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
      const [eventName, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];

      expect(eventName).toBe(REPORT_CSV_APPEND_EVENT);
      expect(payload).toBeInstanceOf(ReportCsvAppendEvent);
      expect(payload).toMatchObject({
        deviceId: 101,
        zoneIdentifier: 'SHP-001',
        transition: GeofenceTransitionType.EXIT,
        durationSeconds: 10.5,
      });
    });

    it('tracks independent states per device_id', () => {
      service.evaluateLocation(
        buildTelemetry({
          device_id: 101,
          identifier: 'SHP-001',
          ...OUTSIDE_SHP_001,
        }),
      );
      service.evaluateLocation(
        buildTelemetry({
          device_id: 102,
          identifier: 'SHP-002',
          ...INSIDE_SHP_002_ONLY,
        }),
      );

      vi.advanceTimersByTime(2000);
      service.evaluateLocation(
        buildTelemetry({
          device_id: 101,
          identifier: 'SHP-001',
          ...INSIDE_SHP_001,
        }),
      );
      service.evaluateLocation(
        buildTelemetry({
          device_id: 102,
          identifier: 'SHP-002',
          ...INSIDE_SHP_002_ONLY,
        }),
      );

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
      const [, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];
      expect(payload.deviceId).toBe(101);
      expect(payload.transition).toBe(GeofenceTransitionType.ENTER);
    });

    it('supports MultiPolygon geometries', () => {
      service.evaluateLocation(
        buildTelemetry({
          device_id: 200,
          identifier: 'SHP-MULTI',
          ...OUTSIDE_SHP_001,
        }),
      );

      vi.advanceTimersByTime(1500);
      service.evaluateLocation(
        buildTelemetry({
          device_id: 200,
          identifier: 'SHP-MULTI',
          ...INSIDE_MULTI_SECOND_POLY,
        }),
      );

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
      const [, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];
      expect(payload.transition).toBe(GeofenceTransitionType.ENTER);
      expect(payload.zoneIdentifier).toBe('SHP-MULTI');
      expect(payload.durationSeconds).toBe(1.5);
    });

    it('treats a point on the polygon boundary as inside (ignoreBoundary: false default)', () => {
      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001));

      vi.advanceTimersByTime(3000);
      service.evaluateLocation(buildTelemetry(BOUNDARY_SHP_001));

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
      const [, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];
      expect(payload.transition).toBe(GeofenceTransitionType.ENTER);
      expect(payload.durationSeconds).toBe(3);
    });

    it('uses Kafka eventTimestampMs for accurate dwell duration even during backlog bursts', () => {
      const t0 = Date.parse('2026-12-10T01:00:00.000Z');
      const t1 = Date.parse('2026-12-10T01:05:30.000Z');

      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001), t0);
      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001), t1);

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
      const [, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];
      expect(payload.durationSeconds).toBe(330);
      expect(payload.timestamp).toBe('2026-12-10T01:05:30.000Z');
    });

    it('ignores out-of-order telemetry with eventTimestampMs earlier than lastEventAt', () => {
      const t1 = Date.parse('2026-12-10T01:05:00.000Z');
      const t0 = Date.parse('2026-12-10T01:00:00.000Z');

      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001), t1);
      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001), t0);

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('ignores out-of-order telemetry arriving between lastTransitionAt and lastEventAt', () => {
      const t0 = Date.parse('2026-12-10T10:00:00.000Z');
      const t1 = Date.parse('2026-12-10T10:05:00.000Z');
      const tLate = Date.parse('2026-12-10T10:02:00.000Z');
      const t2 = Date.parse('2026-12-10T10:08:00.000Z');

      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001), t0);
      service.evaluateLocation(buildTelemetry(INSIDE_SHP_001), t1);
      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001), tLate);

      expect(eventEmitter.emit).not.toHaveBeenCalled();

      service.evaluateLocation(buildTelemetry(OUTSIDE_SHP_001), t2);

      expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
      const [, payload] = eventEmitter.emit.mock.calls[0] as [
        string,
        ReportCsvAppendEvent,
      ];
      expect(payload.transition).toBe(GeofenceTransitionType.EXIT);
      expect(payload.durationSeconds).toBe(480);
    });

    it('isolates device state per (device_id, zoneIdentifier) pair', () => {
      service.evaluateLocation(
        buildTelemetry({
          device_id: 101,
          identifier: 'SHP-001',
          ...INSIDE_SHP_001,
        }),
      );
      vi.advanceTimersByTime(2000);

      service.evaluateLocation(
        buildTelemetry({
          device_id: 101,
          identifier: 'SHP-002',
          ...OUTSIDE_SHP_001,
        }),
      );

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });
  });
});

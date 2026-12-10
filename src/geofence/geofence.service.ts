import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import {
  REPORT_CSV_APPEND_EVENT,
  ReportCsvAppendEvent,
} from '../report/report.events.js';
import type { TelemetryData } from '../telemetry/telemetry-data.type.js';
import { InvalidGeofenceDataError } from './geofence.errors.js';
import {
  GeofenceTransitionType,
  type DeviceGeofenceState,
  type GeofenceFeatureCollection,
  type GeofenceTransitionEvent,
  type GeofenceZone,
} from './geofence.types.js';

@Injectable()
export class GeofenceService implements OnModuleInit {
  private readonly logger = new Logger(GeofenceService.name);
  private readonly zones = new Map<string, GeofenceZone>();
  private readonly deviceStates = new Map<string, DeviceGeofenceState>();

  constructor(
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.loadZones();
  }

  evaluateLocation(data: TelemetryData, eventTimestampMs?: number): void {
    const zone = this.zones.get(data.identifier);
    if (!zone) {
      this.logger.warn(
        `No geofence zone configured for identifier=${data.identifier} (device_id=${data.device_id})`,
      );
      return;
    }

    const isInside = booleanPointInPolygon(
      point([data.longitude, data.latitude]),
      zone.feature,
    );
    const eventTime =
      eventTimestampMs !== undefined && Number.isFinite(eventTimestampMs)
        ? eventTimestampMs
        : Date.now();
    const stateKey = `${data.device_id}:${zone.identifier}`;
    const previousState = this.deviceStates.get(stateKey);

    if (!previousState) {
      this.deviceStates.set(stateKey, {
        isInside,
        lastTransitionAt: eventTime,
      });
      return;
    }

    if (eventTime < previousState.lastTransitionAt) {
      this.logger.warn(
        `Ignoring out-of-order telemetry for device_id=${data.device_id} zone=${zone.identifier} (eventTime=${eventTime} < lastTransitionAt=${previousState.lastTransitionAt})`,
      );
      return;
    }

    if (previousState.isInside === isInside) {
      return;
    }

    const durationSeconds = Number.parseFloat(
      ((eventTime - previousState.lastTransitionAt) / 1000).toFixed(3),
    );
    const transition = isInside
      ? GeofenceTransitionType.ENTER
      : GeofenceTransitionType.EXIT;

    this.deviceStates.set(stateKey, {
      isInside,
      lastTransitionAt: eventTime,
    });

    this.emitTransition(
      this.buildTransitionEvent(
        data,
        zone,
        transition,
        durationSeconds,
        eventTime,
      ),
    );
  }

  private emitTransition(event: GeofenceTransitionEvent): void {
    this.logger.warn(
      `[TRANSITION] ${event.transition} | device_id=${event.deviceId} plate=${event.plate} zone=${event.zoneIdentifier} area="${event.areaName}" duration_s=${event.durationSeconds}`,
    );

    this.eventEmitter.emit(
      REPORT_CSV_APPEND_EVENT,
      new ReportCsvAppendEvent(
        event.timestamp,
        event.deviceId,
        event.plate,
        event.zoneIdentifier,
        event.areaName,
        event.transition,
        event.durationSeconds,
        event.latitude,
        event.longitude,
      ),
    );
  }

  private buildTransitionEvent(
    data: TelemetryData,
    zone: GeofenceZone,
    transition: GeofenceTransitionType,
    durationSeconds: number,
    timestampMs: number,
  ): GeofenceTransitionEvent {
    return {
      deviceId: data.device_id,
      plate: data.plate,
      zoneIdentifier: zone.identifier,
      areaName: zone.areaName,
      transition,
      durationSeconds,
      latitude: data.latitude,
      longitude: data.longitude,
      timestamp: new Date(timestampMs).toISOString(),
    };
  }

  private async loadZones(): Promise<void> {
    const dataPath = this.configService.get<string>(
      'GEOFENCE_DATA_PATH',
      './data/config_areas.geojson',
    );

    const resolvedPath = resolve(dataPath);
    const raw = await readFile(resolvedPath, 'utf-8');

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'malformed JSON';
      throw new InvalidGeofenceDataError(resolvedPath, reason);
    }

    if (!this.isValidFeatureCollection(parsed)) {
      throw new InvalidGeofenceDataError(
        resolvedPath,
        'expected a GeoJSON FeatureCollection with a features array',
      );
    }

    this.zones.clear();

    for (const feature of parsed.features) {
      if (
        feature.geometry?.type !== 'Polygon' &&
        feature.geometry?.type !== 'MultiPolygon'
      ) {
        continue;
      }

      if (!this.hasValidCoordinates(feature.geometry)) {
        this.logger.warn(
          `Skipping GeoJSON feature with invalid polygon coordinates (identifier=${feature.properties?.identifier ?? 'unknown'})`,
        );
        continue;
      }

      const identifier = feature.properties?.identifier;
      const areaName = feature.properties?.area_name;

      if (!identifier || !areaName) {
        this.logger.warn(
          'Skipping GeoJSON feature missing identifier or area_name',
        );
        continue;
      }

      this.zones.set(identifier, {
        identifier,
        areaName,
        feature,
      });
    }

    this.logger.log(
      `Loaded ${this.zones.size} geofence zones from ${resolvedPath}`,
    );
  }

  private isValidFeatureCollection(
    data: unknown,
  ): data is GeofenceFeatureCollection {
    if (typeof data !== 'object' || !data) {
      return false;
    }

    const candidate = data as Record<string, unknown>;
    return (
      candidate.type === 'FeatureCollection' &&
      Array.isArray(candidate.features)
    );
  }

  private hasValidCoordinates(
    geometry: GeofenceZone['feature']['geometry'],
  ): boolean {
    const isValidRing = (ring: unknown): boolean =>
      Array.isArray(ring) &&
      ring.length >= 4 &&
      ring.every(
        (coord) =>
          Array.isArray(coord) &&
          coord.length >= 2 &&
          typeof coord[0] === 'number' &&
          Number.isFinite(coord[0]) &&
          typeof coord[1] === 'number' &&
          Number.isFinite(coord[1]),
      );

    if (geometry.type === 'Polygon') {
      return (
        Array.isArray(geometry.coordinates) &&
        geometry.coordinates.length > 0 &&
        geometry.coordinates.every(isValidRing)
      );
    }

    return (
      Array.isArray(geometry.coordinates) &&
      geometry.coordinates.length > 0 &&
      geometry.coordinates.every(
        (polygon) =>
          Array.isArray(polygon) &&
          polygon.length > 0 &&
          polygon.every(isValidRing),
      )
    );
  }
}

import type { TelemetryData } from '../telemetry/telemetry-data.type.js';

export type GeofenceProperties = {
  identifier: string;
  area_name: string;
};

export type GeofencePolygonGeometry = {
  type: 'Polygon';
  coordinates: number[][][];
};

export type GeofenceMultiPolygonGeometry = {
  type: 'MultiPolygon';
  coordinates: number[][][][];
};

export type GeofenceFeature = {
  type: 'Feature';
  properties: GeofenceProperties;
  geometry: GeofencePolygonGeometry | GeofenceMultiPolygonGeometry;
};

export type GeofenceFeatureCollection = {
  type: 'FeatureCollection';
  features: GeofenceFeature[];
};

export type GeofenceZone = {
  identifier: string;
  areaName: string;
  feature: GeofenceFeature;
};

export enum GeofenceTransitionType {
  ENTER = 'ENTER',
  EXIT = 'EXIT',
}

export type DeviceGeofenceState = {
  isInside: boolean;
  lastTransitionAt: number;
  lastEventAt: number;
};

export type GeofenceTransitionEvent = {
  deviceId: TelemetryData['device_id'];
  plate: TelemetryData['plate'];
  zoneIdentifier: string;
  areaName: string;
  transition: GeofenceTransitionType;
  durationSeconds: number;
  latitude: TelemetryData['latitude'];
  longitude: TelemetryData['longitude'];
  timestamp: string;
};

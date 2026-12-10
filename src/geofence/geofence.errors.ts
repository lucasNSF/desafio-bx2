export class InvalidGeofenceDataError extends Error {
  constructor(filePath: string, reason: string) {
    super(`Invalid geofence GeoJSON at "${filePath}": ${reason}`);
    this.name = InvalidGeofenceDataError.name;
  }
}

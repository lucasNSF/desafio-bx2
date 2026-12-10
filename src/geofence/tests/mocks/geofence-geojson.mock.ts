export const VALID_GEOJSON = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {
        identifier: 'SHP-001',
        area_name: 'Shopping da Bahia',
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
        identifier: 'SHP-002',
        area_name: 'Salvador Shopping',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-38.460922, -12.984551],
            [-38.449826, -12.984551],
            [-38.449826, -12.97553],
            [-38.460922, -12.97553],
            [-38.460922, -12.984551],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        identifier: 'SHP-MULTI',
        area_name: 'Multi Zone',
      },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [-38.5, -13.0],
              [-38.49, -13.0],
              [-38.49, -12.99],
              [-38.5, -12.99],
              [-38.5, -13.0],
            ],
          ],
          [
            [
              [-38.42, -12.92],
              [-38.41, -12.92],
              [-38.41, -12.91],
              [-38.42, -12.91],
              [-38.42, -12.92],
            ],
          ],
        ],
      },
    },
  ],
});

export const INSIDE_SHP_001 = { latitude: -12.983, longitude: -38.46 };
export const OUTSIDE_SHP_001 = { latitude: -12.95, longitude: -38.4 };
export const BOUNDARY_SHP_001 = { latitude: -12.983, longitude: -38.466682 };
export const INSIDE_SHP_002_ONLY = { latitude: -12.98, longitude: -38.452 };
export const INSIDE_MULTI_SECOND_POLY = { latitude: -12.915, longitude: -38.415 };

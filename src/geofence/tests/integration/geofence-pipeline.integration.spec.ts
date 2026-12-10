import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GeofenceModule } from '../../geofence.module.js';
import { ReportModule } from '../../../report/report.module.js';
import { TelemetryModule } from '../../../telemetry/telemetry.module.js';
import { TelemetryService } from '../../../telemetry/telemetry.service.js';
import {
  INSIDE_SHP_001,
  OUTSIDE_SHP_001,
  VALID_GEOJSON,
} from '../mocks/geofence-geojson.mock.js';
import { buildTelemetry } from '../utils/telemetry-builder.util.js';

describe('Geofence Pipeline (Integration)', () => {
  let tempDir: string;
  let geojsonPath: string;
  let csvPath: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'bx2-geofence-'));
    geojsonPath = join(tempDir, 'config_areas.geojson');
    csvPath = join(tempDir, 'movimentacoes.csv');
    await writeFile(geojsonPath, VALID_GEOJSON, 'utf-8');
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function createTestApp() {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              GEOFENCE_DATA_PATH: geojsonPath,
              CSV_OUTPUT_PATH: csvPath,
            }),
          ],
        }),
        EventEmitterModule.forRoot(),
        GeofenceModule,
        ReportModule,
        TelemetryModule,
      ],
    }).compile();

    await moduleRef.init();
    return moduleRef;
  }

  it('processes telemetry transitions into CSV and preserves history across restarts', async () => {
    const t0 = Date.parse('2026-12-10T10:00:00.000Z');
    const t1 = Date.parse('2026-12-10T10:02:00.000Z');
    const t2 = Date.parse('2026-12-10T10:05:00.000Z');
    const t3 = Date.parse('2026-12-10T10:08:00.000Z');

    const firstApp = await createTestApp();
    const firstTelemetry = firstApp.get(TelemetryService);

    firstTelemetry.processLocation(buildTelemetry(OUTSIDE_SHP_001), t0);
    firstTelemetry.processLocation(buildTelemetry(INSIDE_SHP_001), t1);
    await firstApp.close();

    const secondApp = await createTestApp();
    const secondTelemetry = secondApp.get(TelemetryService);

    secondTelemetry.processLocation(buildTelemetry(INSIDE_SHP_001), t2);
    secondTelemetry.processLocation(buildTelemetry(OUTSIDE_SHP_001), t3);
    await secondApp.close();

    const csvContent = await readFile(csvPath, 'utf-8');
    const lines = csvContent.trim().split('\n');

    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      'timestamp,device_id,plate,zone_identifier,area_name,transition,duration_seconds,latitude,longitude',
    );
    expect(lines[1]).toBe(
      `2026-12-10T10:02:00.000Z,101,SHP-0001,SHP-001,Shopping da Bahia,ENTER,120,${INSIDE_SHP_001.latitude},${INSIDE_SHP_001.longitude}`,
    );
    expect(lines[2]).toBe(
      `2026-12-10T10:08:00.000Z,101,SHP-0001,SHP-001,Shopping da Bahia,EXIT,180,${OUTSIDE_SHP_001.latitude},${OUTSIDE_SHP_001.longitude}`,
    );
  });
});

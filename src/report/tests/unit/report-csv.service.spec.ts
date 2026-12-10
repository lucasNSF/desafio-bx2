import { createWriteStream, type WriteStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { GeofenceTransitionType } from '../../../geofence/geofence.types.js';
import { ReportCsvService } from '../../report-csv.service.js';
import { ReportCsvAppendEvent } from '../../report.events.js';

vi.mock('node:fs', () => ({
  createWriteStream: vi.fn(),
}));

vi.mock('node:fs/promises', () => ({
  mkdir: vi.fn(),
  stat: vi.fn(),
}));

describe('ReportCsvService', () => {
  let service: ReportCsvService;
  let configService: MockProxy<ConfigService>;
  let mockStream: MockProxy<WriteStream>;

  beforeEach(async () => {
    configService = mock<ConfigService>();
    vi.mocked(configService.get).mockReturnValue('./data/movimentacoes.csv');

    mockStream = mock<WriteStream>({ destroyed: false, writableEnded: false });
    vi.mocked(mockStream.end).mockImplementation((cb?: () => void) => {
      cb?.();
      return mockStream;
    });

    vi.mocked(createWriteStream).mockReturnValue(mockStream);
    vi.mocked(mkdir).mockResolvedValue(undefined);

    const enoent = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    vi.mocked(stat).mockRejectedValue(enoent);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ReportCsvService,
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = moduleRef.get(ReportCsvService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('onModuleInit', () => {
    it('opens a WriteStream in append mode and writes the CSV header when file does not exist', async () => {
      const expectedPath = resolve('./data/movimentacoes.csv');

      await service.onModuleInit();

      expect(mkdir).toHaveBeenCalledWith(dirname(expectedPath), {
        recursive: true,
      });
      expect(createWriteStream).toHaveBeenCalledWith(expectedPath, {
        flags: 'a',
        encoding: 'utf-8',
      });
      expect(mockStream.write).toHaveBeenCalledWith(
        'timestamp,device_id,plate,zone_identifier,area_name,transition,duration_seconds,latitude,longitude\n',
      );
    });

    it('preserves existing non-empty CSV file without duplicating the header', async () => {
      vi.mocked(stat).mockResolvedValueOnce({ size: 256 } as Awaited<
        ReturnType<typeof stat>
      >);

      await service.onModuleInit();

      expect(mockStream.write).not.toHaveBeenCalled();
    });
  });

  describe('handleCsvAppend', () => {
    it('appends a formatted CSV row with RFC 4180 escaping when stream is open', async () => {
      await service.onModuleInit();
      vi.mocked(mockStream.write).mockClear();

      service.handleCsvAppend(
        new ReportCsvAppendEvent(
          '2026-12-10T00:00:05.250Z',
          101,
          'SHP-0001',
          'SHP-001',
          'Shopping, "Bahia"',
          GeofenceTransitionType.ENTER,
          5.25,
          -12.983,
          -38.46,
        ),
      );

      expect(mockStream.write).toHaveBeenCalledWith(
        '2026-12-10T00:00:05.250Z,101,SHP-0001,SHP-001,"Shopping, ""Bahia""",ENTER,5.25,-12.983,-38.46\n',
      );
    });

    it('skips writing when stream is not initialized', () => {
      service.handleCsvAppend(
        new ReportCsvAppendEvent(
          '2026-12-10T00:00:05.250Z',
          101,
          'SHP-0001',
          'SHP-001',
          'Shopping da Bahia',
          GeofenceTransitionType.ENTER,
          5.25,
          -12.983,
          -38.46,
        ),
      );

      expect(mockStream.write).not.toHaveBeenCalled();
    });
  });

  describe('onModuleDestroy', () => {
    it('closes the WriteStream gracefully', async () => {
      await service.onModuleInit();

      await service.onModuleDestroy();

      expect(mockStream.end).toHaveBeenCalledTimes(1);
    });

    it('resolves immediately without hanging when stream is already destroyed', async () => {
      mockStream.destroyed = true;
      await service.onModuleInit();

      await service.onModuleDestroy();

      expect(mockStream.end).not.toHaveBeenCalled();
    });
  });
});

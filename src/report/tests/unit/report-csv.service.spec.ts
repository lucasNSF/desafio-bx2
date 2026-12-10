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
    vi.mocked(mockStream.write).mockReturnValue(true);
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
    it('tracks backpressure when write returns false and clears it on drain', async () => {
      await service.onModuleInit();
      vi.mocked(mockStream.write).mockClear();
      vi.mocked(mockStream.write).mockReturnValueOnce(false);

      let drainHandler: (() => void) | undefined;
      vi.mocked(mockStream.once).mockImplementation(
        (event: string | symbol, listener: (...args: unknown[]) => void) => {
          if (event === 'drain') {
            drainHandler = listener as () => void;
          }
          return mockStream;
        },
      );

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

      expect(mockStream.once).toHaveBeenCalledWith(
        'drain',
        expect.any(Function),
      );

      drainHandler?.();

      vi.mocked(mockStream.write).mockReturnValueOnce(false);
      service.handleCsvAppend(
        new ReportCsvAppendEvent(
          '2026-12-10T00:00:10.000Z',
          101,
          'SHP-0001',
          'SHP-001',
          'Shopping da Bahia',
          GeofenceTransitionType.EXIT,
          4.75,
          -12.95,
          -38.4,
        ),
      );

      expect(mockStream.once).toHaveBeenCalledTimes(2);
    });

    it('invalidates the stream when a WriteStream error event fires', async () => {
      let errorHandler: ((error: Error) => void) | undefined;
      vi.mocked(mockStream.on).mockImplementation(
        (event: string | symbol, listener: (...args: unknown[]) => void) => {
          if (event === 'error') {
            errorHandler = listener as (error: Error) => void;
          }
          return mockStream;
        },
      );

      await service.onModuleInit();
      vi.mocked(mockStream.write).mockClear();

      errorHandler?.(new Error('ENOSPC: no space left on device'));

      expect(mockStream.destroy).toHaveBeenCalledTimes(1);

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

    it('resolves cleanly when the WriteStream emits an error during close', async () => {
      await service.onModuleInit();

      let closeErrorHandler: ((error: Error) => void) | undefined;
      vi.mocked(mockStream.once).mockImplementation(
        (event: string | symbol, listener: (...args: unknown[]) => void) => {
          if (event === 'error') {
            closeErrorHandler = listener as (error: Error) => void;
          }
          return mockStream;
        },
      );
      vi.mocked(mockStream.end).mockImplementation(() => {
        closeErrorHandler?.(new Error('EIO: disk flush error'));
        return mockStream;
      });

      await expect(service.onModuleDestroy()).resolves.toBeUndefined();
    });

    it('resolves immediately without hanging when stream is already destroyed', async () => {
      mockStream.destroyed = true;
      await service.onModuleInit();

      await service.onModuleDestroy();

      expect(mockStream.end).not.toHaveBeenCalled();
    });
  });
});

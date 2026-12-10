import { createWriteStream, type WriteStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import {
  REPORT_CSV_APPEND_EVENT,
  ReportCsvAppendEvent,
} from './report.events.js';

@Injectable()
export class ReportCsvService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReportCsvService.name);
  private readonly csvHeader =
    'timestamp,device_id,plate,zone_identifier,area_name,transition,duration_seconds,latitude,longitude\n';
  private stream: WriteStream | null = null;
  private isBackpressured = false;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const outputPath = this.configService.get<string>(
      'CSV_OUTPUT_PATH',
      './data/movimentacoes.csv',
    );
    const resolvedPath = resolve(outputPath);

    await mkdir(dirname(resolvedPath), { recursive: true });

    const shouldWriteHeader = await this.isFileMissingOrEmpty(resolvedPath);

    this.stream = createWriteStream(resolvedPath, {
      flags: 'a',
      encoding: 'utf-8',
    });

    this.stream.on('error', (error) => {
      this.logger.error(
        `CSV WriteStream error at ${resolvedPath}: ${error.message}`,
        error.stack,
      );
      this.isBackpressured = false;
      this.stream?.destroy();
      this.stream = null;
    });

    if (shouldWriteHeader) {
      this.stream.write(this.csvHeader);
    }

    this.logger.log(`CSV report stream opened at ${resolvedPath}`);
  }

  onModuleDestroy(): Promise<void> {
    if (!this.stream || this.stream.destroyed || this.stream.writableEnded) {
      this.stream = null;
      return Promise.resolve();
    }

    const activeStream = this.stream;
    return new Promise((resolveStream) => {
      let settled = false;

      const onError = (error: Error): void => {
        if (settled) {
          return;
        }
        settled = true;
        this.logger.error(
          `CSV report stream failed while closing: ${error.message}`,
          error.stack,
        );
        this.stream = null;
        resolveStream();
      };

      activeStream.once('error', onError);
      activeStream.end(() => {
        if (settled) {
          return;
        }
        settled = true;
        activeStream.off('error', onError);
        this.logger.log('CSV report stream closed');
        this.stream = null;
        resolveStream();
      });
    });
  }

  @OnEvent(REPORT_CSV_APPEND_EVENT)
  handleCsvAppend(payload: ReportCsvAppendEvent): void {
    if (!this.stream || this.stream.destroyed || this.stream.writableEnded) {
      this.logger.warn(
        `Skipped CSV append; stream is not open | device_id=${payload.deviceId}`,
      );
      return;
    }

    const row = [
      this.escapeCsvField(payload.timestamp),
      payload.deviceId,
      this.escapeCsvField(payload.plate),
      this.escapeCsvField(payload.zoneIdentifier),
      this.escapeCsvField(payload.areaName),
      this.escapeCsvField(payload.transition),
      payload.durationSeconds,
      payload.latitude,
      payload.longitude,
    ].join(',');

    const canContinue = this.stream.write(`${row}\n`);
    if (!canContinue && !this.isBackpressured) {
      this.isBackpressured = true;
      this.logger.warn(
        'CSV WriteStream backpressure detected; waiting for drain event',
      );
      this.stream.once('drain', () => {
        this.isBackpressured = false;
        this.logger.log('CSV WriteStream drained');
      });
    }
  }

  private async isFileMissingOrEmpty(filePath: string): Promise<boolean> {
    try {
      const fileStat = await stat(filePath);
      return fileStat.size === 0;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return true;
      }

      throw error;
    }
  }

  private escapeCsvField(value: string): string {
    if (/[,"\n\r]/.test(value)) {
      return `"${value.replaceAll('"', '""')}"`;
    }
    return value;
  }
}

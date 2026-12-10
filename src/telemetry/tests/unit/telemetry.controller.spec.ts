import type { KafkaContext } from '@nestjs/microservices';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { buildTelemetry } from '../../../geofence/tests/utils/telemetry-builder.util.js';
import { TelemetryController } from '../../telemetry.controller.js';
import { TelemetryService } from '../../telemetry.service.js';

describe(TelemetryController.name, () => {
  let controller: TelemetryController;
  let telemetryService: MockProxy<TelemetryService>;

  beforeEach(async () => {
    telemetryService = mock<TelemetryService>();

    const moduleRef = await Test.createTestingModule({
      controllers: [TelemetryController],
      providers: [{ provide: TelemetryService, useValue: telemetryService }],
    }).compile();

    controller = moduleRef.get(TelemetryController);
  });

  it('extracts numeric Kafka message timestamp and delegates to TelemetryService', () => {
    const payload = buildTelemetry();
    const context = {
      getMessage: vi.fn().mockReturnValue({ timestamp: '1796860805000' }),
    } as unknown as KafkaContext;

    controller.handleLocationUpdates(payload, context);

    expect(telemetryService.processLocation).toHaveBeenCalledWith(
      payload,
      1796860805000,
    );
  });

  it('passes undefined eventTimestampMs when Kafka message timestamp is missing or invalid', () => {
    const payload = buildTelemetry();
    const invalidTimestamps = [
      'not-a-number',
      '123abc',
      '',
      '   ',
      '-100',
      undefined,
    ];

    for (const timestamp of invalidTimestamps) {
      const context = {
        getMessage: vi.fn().mockReturnValue({ timestamp }),
      } as unknown as KafkaContext;

      controller.handleLocationUpdates(payload, context);

      expect(telemetryService.processLocation).toHaveBeenLastCalledWith(
        payload,
        undefined,
      );
    }
  });

  it('passes undefined eventTimestampMs when context is not a valid KafkaContext', () => {
    const payload = buildTelemetry();

    controller.handleLocationUpdates(payload, null);
    expect(telemetryService.processLocation).toHaveBeenLastCalledWith(
      payload,
      undefined,
    );

    controller.handleLocationUpdates(payload, {});
    expect(telemetryService.processLocation).toHaveBeenLastCalledWith(
      payload,
      undefined,
    );
  });
});

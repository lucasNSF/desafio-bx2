import { z } from 'zod';

export const telemetryDataSchema = z.object({
  code: z.string(),
  identifier: z.string().trim().min(1),
  device_id: z.number(),
  plate: z.string(),
  group_id: z.number(),
  group_name: z.string(),
  device_type: z.string(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  type: z.string(),
});

export type TelemetryData = z.infer<typeof telemetryDataSchema>;

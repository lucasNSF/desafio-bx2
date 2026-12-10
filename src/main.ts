import { readFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { type MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module.js';

function getRequiredEnv(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function getOptionalPositiveIntEnv(key: string, defaultValue: number): number {
  const raw = process.env[key]?.trim();
  if (!raw) {
    return defaultValue;
  }

  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid numeric environment variable ${key}: "${raw}"`);
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`Environment variable ${key} must be a positive integer`);
  }

  return parsed;
}

async function bootstrap(): Promise<void> {
  const brokers = getRequiredEnv('KAFKA_BROKER')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);

  if (brokers.length === 0) {
    throw new Error('KAFKA_BROKER must contain at least one valid broker host');
  }

  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AppModule,
    {
      transport: Transport.KAFKA,
      options: {
        postfixId: process.env.KAFKA_POSTFIX_ID ?? '',
        client: {
          clientId: getRequiredEnv('KAFKA_CLIENT_ID'),
          brokers,
          connectionTimeout: getOptionalPositiveIntEnv(
            'KAFKA_CONNECTION_TIMEOUT_MS',
            10_000,
          ),
          authenticationTimeout: getOptionalPositiveIntEnv(
            'KAFKA_AUTH_TIMEOUT_MS',
            10_000,
          ),
          requestTimeout: getOptionalPositiveIntEnv(
            'KAFKA_REQUEST_TIMEOUT_MS',
            30_000,
          ),
          ssl: {
            rejectUnauthorized:
              process.env.KAFKA_SSL_REJECT_UNAUTHORIZED !== 'false',
            ca: [readFileSync(getRequiredEnv('KAFKA_SSL_CA_PATH'), 'utf-8')],
            cert: readFileSync(getRequiredEnv('KAFKA_SSL_CERT_PATH'), 'utf-8'),
            key: readFileSync(getRequiredEnv('KAFKA_SSL_KEY_PATH'), 'utf-8'),
            passphrase: getRequiredEnv('KAFKA_SSL_KEY_PASSPHRASE'),
          },
        },
        consumer: {
          groupId: getRequiredEnv('KAFKA_GROUP_ID'),
        },
      },
    },
  );

  app.enableShutdownHooks();

  await app.listen();
}

await bootstrap();

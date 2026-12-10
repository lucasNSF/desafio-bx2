import { readFileSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      postfixId: config.get<string>('KAFKA_POSTFIX_ID', ''),
      client: {
        clientId: config.getOrThrow<string>('KAFKA_CLIENT_ID'),
        brokers: config.getOrThrow<string>('KAFKA_BROKER').split(','),
        ssl: {
          rejectUnauthorized:
            config.get<string>('KAFKA_SSL_REJECT_UNAUTHORIZED') === 'true',
          ca: [
            readFileSync(
              config.getOrThrow<string>('KAFKA_SSL_CA_PATH'),
              'utf-8',
            ),
          ],
          cert: readFileSync(
            config.getOrThrow<string>('KAFKA_SSL_CERT_PATH'),
            'utf-8',
          ),
          key: readFileSync(
            config.getOrThrow<string>('KAFKA_SSL_KEY_PATH'),
            'utf-8',
          ),
          passphrase: config
            .getOrThrow<string>('KAFKA_SSL_KEY_PASSPHRASE')
            .trim(),
        },
      },
      consumer: {
        groupId: config.getOrThrow<string>('KAFKA_GROUP_ID'),
      },
    },
  });

  app.enableShutdownHooks();

  await app.init();
  await app.startAllMicroservices();
}

await bootstrap();

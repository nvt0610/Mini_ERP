import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { corsOrigins, trustProxy } from './config/http-options';
import { setupApp } from './setup-app';
import { setupSwagger, SWAGGER_PATH, swaggerEnabled } from './swagger';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  // Mọi log của Nest (kể cả lỗi 500 từ ExceptionsHandler) đi qua pino, kèm request id.
  app.useLogger(app.get(PinoLogger));
  setupApp(app);
  app.enableCors({ origin: corsOrigins() });

  // Sau nginx / load balancer: lấy IP thật của client (rate limit theo IP).
  const proxy = trustProxy();
  if (proxy !== undefined) app.set('trust proxy', proxy);

  // SIGTERM (docker stop) → gọi onModuleDestroy: đóng worker BullMQ, queue, Prisma.
  app.enableShutdownHooks();

  if (swaggerEnabled()) setupSwagger(app);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  if (swaggerEnabled()) {
    Logger.log(
      `Swagger: http://localhost:${port}/${SWAGGER_PATH}`,
      'Bootstrap',
    );
  }
}
void bootstrap();

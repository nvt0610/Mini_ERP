import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp } from './setup-app';
import { setupSwagger, SWAGGER_PATH, swaggerEnabled } from './swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  setupApp(app);
  app.enableCors({ origin: 'http://localhost:5173' });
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

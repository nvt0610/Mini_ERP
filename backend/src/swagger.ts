import { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';

export const SWAGGER_PATH = 'api/docs';

/**
 * Swagger UI tại /api/docs, OpenAPI JSON tại /api/docs-json (dùng để sinh client cho FE).
 * SWAGGER_ENABLED=true/false quyết định; bỏ trống thì bật khi NODE_ENV khác production.
 */
export function swaggerEnabled(): boolean {
  const flag = process.env.SWAGGER_ENABLED;
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return process.env.NODE_ENV !== 'production';
}

/** OpenAPI document (dùng cho Swagger UI và script `openapi:dump` sinh type FE). */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Mini ERP API')
    .setDescription(
      [
        'API Mini ERP (kho & bán hàng, mô phỏng lõi ERPNext).',
        '',
        'Cách thử route cần đăng nhập:',
        '1. Gọi `POST /api/auth/login` → copy `access_token`.',
        '2. Bấm **Authorize** (góc phải) → dán token → Authorize.',
        '',
        'Phân quyền theo role: xem docs/MiniERP_Roles.md.',
      ].join('\n'),
    )
    .setVersion('0.1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'access-token',
    )
    .build();

  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: INestApplication): void {
  const document = createOpenApiDocument(app);
  SwaggerModule.setup(SWAGGER_PATH, app, document, {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
    swaggerOptions: { persistAuthorization: true },
    customSiteTitle: 'Mini ERP API',
  });
}

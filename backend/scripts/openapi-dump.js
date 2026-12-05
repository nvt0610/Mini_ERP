// Ghi OpenAPI JSON ra file mà không mở cổng (không cần DB/Redis đang chạy).
// Cần `nest build` trước: Swagger CLI plugin chỉ chạy lúc build.
// Dùng: node scripts/openapi-dump.js ../frontend/openapi.json
process.env.JWT_ACCESS_SECRET ??= 'openapi-dump-only-secret-0123456789abcdef';
process.env.DATABASE_URL ??= 'postgresql://x:x@localhost:5432/x';
const fs = require('node:fs');
const path = require('node:path');
const { NestFactory } = require('@nestjs/core');
const dist = path.join(__dirname, '..', 'dist');
const { AppModule } = require(path.join(dist, 'app.module'));
const { setupApp } = require(path.join(dist, 'setup-app'));
const { createOpenApiDocument } = require(path.join(dist, 'swagger'));

(async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  setupApp(app);
  const doc = createOpenApiDocument(app);
  const out = path.resolve(process.argv[2] ?? '../frontend/openapi.json');
  fs.writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
  console.log(`OpenAPI: ${Object.keys(doc.paths).length} path → ${out}`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

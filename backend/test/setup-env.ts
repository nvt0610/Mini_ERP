// Chạy trước mọi file e2e: trỏ Prisma sang DB test, không bao giờ đụng DB dev.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { testDatabaseUrl } = require('./test-db-url') as {
  testDatabaseUrl: () => string;
};

process.env.DATABASE_URL = testDatabaseUrl();

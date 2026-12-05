// Chạy trước mọi file e2e: trỏ Prisma sang DB test, không bao giờ đụng DB dev.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { testDatabaseUrl } = require('./test-db-url') as {
  testDatabaseUrl: () => string;
};

process.env.DATABASE_URL = testDatabaseUrl();
// Test đăng nhập rất nhiều lần; bài test rate limit tự đặt giới hạn thấp.
process.env.AUTH_RATE_LIMIT ??= '100000';
// Không in log request trong test (bài test request id tự kiểm header).
process.env.LOG_LEVEL ??= 'silent';

// Tạo DB test (nếu chưa có) và áp các migration còn thiếu: npm run test:db:prepare
// Không xoá dữ liệu — mỗi file e2e tự TRUNCATE các bảng nó dùng.
const { execSync } = require('node:child_process');
const { testDatabaseUrl } = require('./test-db-url');

const url = testDatabaseUrl();
if (!new URL(url).pathname.endsWith('_test')) {
  throw new Error('Từ chối: tên DB test phải kết thúc bằng _test');
}
execSync('npx prisma migrate deploy', {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url },
});

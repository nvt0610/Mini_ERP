// URL DB cho e2e test: TEST_DATABASE_URL, hoặc DATABASE_URL với tên DB thêm hậu tố _test.
require('dotenv').config({ quiet: true });

function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `${url.pathname.replace(/\/$/, '')}_test`;
  return url.toString();
}

module.exports = { testDatabaseUrl };

import { validateEnv } from './env.validation';

const ok = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('cấu hình tối thiểu hợp lệ', () => {
    expect(validateEnv({ ...ok })).toMatchObject(ok);
  });

  it('gom mọi lỗi vào một thông báo', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: 'mysql://x',
        JWT_ACCESS_SECRET: 'ngan',
        REDIS_URL: 'localhost:6379',
        APP_TIMEZONE: 'Sao/Hoa',
        PORT: 'abc',
      }),
    ).toThrow(
      /DATABASE_URL[\s\S]*JWT_ACCESS_SECRET[\s\S]*REDIS_URL[\s\S]*APP_TIMEZONE[\s\S]*PORT/,
    );
  });

  it('biến tuỳ chọn bỏ trống thì bỏ qua', () => {
    expect(() => validateEnv({ ...ok, REDIS_URL: '', PORT: '' })).not.toThrow();
  });
});

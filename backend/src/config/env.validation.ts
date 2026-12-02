/**
 * Kiểm tra biến môi trường lúc khởi động (ConfigModule `validate`): thiếu/sai → app dừng ngay
 * với thông báo rõ ràng, thay vì lỗi khó hiểu lúc chạy. Danh sách biến: backend/.env.example.
 */
type Env = Record<string, unknown>;

const int = (env: Env, key: string, min: number, errors: string[]) => {
  const v = env[key];
  if (v === undefined || v === '') return;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min)
    errors.push(`${key} phải là số nguyên ≥ ${min}`);
};

export function validateEnv(env: Env): Env {
  const errors: string[] = [];
  const str = (k: string): string => {
    const v = env[k];
    return typeof v === 'string' ? v : '';
  };

  if (!/^postgres(ql)?:\/\//.test(str('DATABASE_URL'))) {
    errors.push('DATABASE_URL thiếu hoặc không phải URL postgresql://');
  }
  if (str('JWT_ACCESS_SECRET').length < 32) {
    errors.push('JWT_ACCESS_SECRET phải có ít nhất 32 ký tự');
  }
  if (env.REDIS_URL && !/^rediss?:\/\//.test(str('REDIS_URL'))) {
    errors.push('REDIS_URL phải bắt đầu bằng redis:// hoặc rediss://');
  }
  if (env.APP_TIMEZONE) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: str('APP_TIMEZONE') });
    } catch {
      errors.push(`APP_TIMEZONE không hợp lệ: ${str('APP_TIMEZONE')}`);
    }
  }
  int(env, 'PORT', 1, errors);
  int(env, 'JWT_ACCESS_TTL_SECONDS', 60, errors);
  int(env, 'JWT_REFRESH_TTL_DAYS', 1, errors);
  int(env, 'AUTH_RATE_LIMIT', 1, errors);

  if (errors.length) {
    throw new Error(
      `Cấu hình môi trường không hợp lệ:\n- ${errors.join('\n- ')}`,
    );
  }
  return env;
}

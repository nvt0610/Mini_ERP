import { ConfigService } from '@nestjs/config';

export interface AuthConfig {
  accessSecret: string;
  accessTtlSeconds: number;
  refreshTtlDays: number;
}

/** Đọc cấu hình auth từ env, dừng app ngay nếu thiếu/không an toàn. */
export function loadAuthConfig(config: ConfigService): AuthConfig {
  const accessSecret = config.get<string>('JWT_ACCESS_SECRET') ?? '';
  if (accessSecret.length < 32) {
    throw new Error(
      'JWT_ACCESS_SECRET phải có ít nhất 32 ký tự (xem backend/.env.example)',
    );
  }
  return {
    accessSecret,
    accessTtlSeconds: Number(config.get('JWT_ACCESS_TTL_SECONDS') ?? 900),
    refreshTtlDays: Number(config.get('JWT_REFRESH_TTL_DAYS') ?? 7),
  };
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

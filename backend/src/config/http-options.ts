/**
 * Cấu hình HTTP đọc từ env — hàm thuần để unit test.
 *
 * CORS_ORIGIN: danh sách origin cách nhau dấu phẩy (FE được gọi API).
 *   Bỏ trống → http://localhost:5173 (Vite dev). Không dùng cookie nên không cần credentials.
 * TRUST_PROXY: khi app đứng sau nginx / load balancer, để req.ip là IP thật của client
 *   (rate limit đăng nhập đếm theo IP). Giá trị như Express "trust proxy":
 *   true | false | số tầng proxy (vd. 1) | danh sách IP/subnet/loopback cách nhau dấu phẩy.
 *   Bỏ trống → không tin header X-Forwarded-For.
 */
export const DEFAULT_CORS_ORIGIN = 'http://localhost:5173';

export function corsOrigins(raw = process.env.CORS_ORIGIN): string[] {
  const list = (raw ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return list.length ? list : [DEFAULT_CORS_ORIGIN];
}

export function trustProxy(
  raw = process.env.TRUST_PROXY,
): boolean | number | string | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

/** Lỗi cấu hình (dùng trong validateEnv). */
export function httpOptionErrors(env: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const cors = typeof env.CORS_ORIGIN === 'string' ? env.CORS_ORIGIN : '';
  for (const origin of corsOrigins(cors)) {
    if (origin !== '*' && !/^https?:\/\/[^/\s]+$/.test(origin)) {
      errors.push(`CORS_ORIGIN có origin không hợp lệ: ${origin}`);
    }
  }
  return errors;
}

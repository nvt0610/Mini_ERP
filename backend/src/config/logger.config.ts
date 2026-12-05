import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';

export const LOG_LEVELS = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;

/** Chỉ nhận request id gọn, an toàn để ghi log (không cho chèn ký tự lạ vào log). */
const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/** Lấy x-request-id từ client/proxy nếu hợp lệ, không thì tạo UUID mới; luôn trả lại ở header. */
export function requestId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && VALID_REQUEST_ID.test(incoming)
      ? incoming
      : randomUUID();
  res.setHeader('x-request-id', id);
  return id;
}

/**
 * Log có cấu trúc (pino): production → JSON một dòng (đưa vào Loki / ELK / CloudWatch),
 * dev → pino-pretty dễ đọc. Mỗi request một dòng log kèm `req.id`; log trong service cùng
 * request mang cùng id. Không ghi header Authorization, cookie, body.
 */
export function loggerParams(env = process.env): Params {
  const production = env.NODE_ENV === 'production';
  return {
    pinoHttp: {
      level: env.LOG_LEVEL || (production ? 'info' : 'debug'),
      genReqId: requestId,
      customProps: (req) => ({
        user_id: (req as IncomingMessage & { user?: { id: string } }).user?.id,
      }),
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500
          ? 'error'
          : res.statusCode >= 400
            ? 'warn'
            : 'info',
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: {
        // Health check bị gọi liên tục bởi Docker / load balancer.
        ignore: (req) => req.url === '/api/health',
      },
      transport: production
        ? undefined
        : {
            target: 'pino-pretty',
            options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' },
          },
    },
  };
}

import { Role } from '@prisma/client';

/** User đã xác thực, lấy từ access token. */
export interface AuthUser {
  id: string;
  roles: Role[];
}

export interface AccessTokenPayload {
  sub: string;
  /** Chỉ để FE hiển thị; guard luôn lấy role mới nhất từ DB */
  roles: Role[];
  /** token_version của user lúc cấp token */
  tv: number;
}

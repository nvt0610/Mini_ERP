import { Role } from '@prisma/client';

/** User đã xác thực, lấy từ access token. */
export interface AuthUser {
  id: string;
  roles: Role[];
}

export interface AccessTokenPayload {
  sub: string;
  roles: Role[];
}

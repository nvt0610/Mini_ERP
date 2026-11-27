import { UserView } from '../user.view';

export class TokenPair {
  /** JWT, gửi kèm header `Authorization: Bearer <access_token>` */
  access_token!: string;

  /**
   * Số giây access token còn hiệu lực
   * @example 900
   */
  access_token_expires_in!: number;

  /** Chuỗi ngẫu nhiên, dùng 1 lần ở /api/auth/refresh hoặc /api/auth/logout */
  refresh_token!: string;

  refresh_token_expires_at!: Date;
}

export class LoginResult extends TokenPair {
  user!: UserView;
}

export class UsersPage {
  data!: UserView[];

  /** @example 12 */
  total!: number;

  /** @example 1 */
  page!: number;

  /** @example 20 */
  page_size!: number;
}

export class ErrorResponse {
  /** @example 401 */
  statusCode!: number;

  /** @example Email hoặc mật khẩu không đúng */
  message!: string | string[];
}

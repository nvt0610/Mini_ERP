import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { AccessTokenPayload } from '../../common/auth/auth-user';
import { PrismaService } from '../../prisma/prisma.service';
import { AUTH_CONFIG } from './auth.config';
import type { AuthConfig } from './auth.config';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './password';
import type { LoginResult, TokenPair } from './dto/auth-response.dto';
import { toUserView, userSelect } from './user.view';
import type { UserView } from './user.view';

const INVALID_LOGIN = 'Email hoặc mật khẩu không đúng';
const INVALID_REFRESH = 'Refresh token không hợp lệ hoặc đã hết hạn';

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  async login(email: string, password: string): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { ...userSelect, password_hash: true },
    });
    // Luôn verify (kể cả khi không có user) để không lộ email nào tồn tại qua thời gian phản hồi.
    const ok = await verifyPassword(
      password,
      user?.password_hash ?? DUMMY_PASSWORD_HASH,
    );
    if (!user || !ok || !user.enabled)
      throw new UnauthorizedException(INVALID_LOGIN);

    const view = toUserView(user);
    return { ...(await this.issueTokens(view)), user: view };
  }

  /** Đổi refresh token cũ lấy cặp token mới (rotation). Dùng lại token đã thu hồi → thu hồi hết phiên của user. */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const token = await this.prisma.refreshToken.findUnique({
      where: { token_hash: hashRefreshToken(refreshToken) },
      include: { user: { select: userSelect } },
    });
    if (!token) throw new UnauthorizedException(INVALID_REFRESH);

    if (token.revoked_at) {
      await this.revokeAllForUser(token.user_id);
      throw new UnauthorizedException(INVALID_REFRESH);
    }
    if (token.expires_at <= new Date() || !token.user.enabled) {
      throw new UnauthorizedException(INVALID_REFRESH);
    }

    // Thu hồi có điều kiện: 2 request refresh song song chỉ 1 cái thắng.
    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: token.id, revoked_at: null },
      data: { revoked_at: new Date() },
    });
    if (revoked.count !== 1) {
      await this.revokeAllForUser(token.user_id);
      throw new UnauthorizedException(INVALID_REFRESH);
    }
    return this.issueTokens(toUserView(token.user));
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { token_hash: hashRefreshToken(refreshToken), revoked_at: null },
      data: { revoked_at: new Date() },
    });
  }

  async me(userId: string): Promise<UserView> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: userSelect,
    });
    if (!user || !user.enabled)
      throw new UnauthorizedException('Tài khoản không còn hiệu lực');
    return toUserView(user);
  }

  async changePassword(
    userId: string,
    current: string,
    next: string,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await verifyPassword(current, user.password_hash))) {
      throw new UnauthorizedException('Mật khẩu hiện tại không đúng');
    }
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password_hash: await hashPassword(next),
          token_version: { increment: 1 }, // access token cũ hết hiệu lực ngay
          updated_by: userId,
        },
      }),
      this.revokeAllForUserQuery(userId),
    ]);
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.revokeAllForUserQuery(userId);
  }

  private revokeAllForUserQuery(userId: string) {
    return this.prisma.refreshToken.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: new Date() },
    });
  }

  private async issueTokens(user: UserView): Promise<TokenPair> {
    const { token_version } = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { token_version: true },
    });
    const payload: AccessTokenPayload = {
      sub: user.id,
      roles: user.roles,
      tv: token_version,
    };
    const access_token = await this.jwt.signAsync(payload, {
      expiresIn: this.config.accessTtlSeconds,
    });

    const refresh_token = randomBytes(32).toString('base64url');
    const refresh_token_expires_at = new Date(
      Date.now() + this.config.refreshTtlDays * 24 * 60 * 60 * 1000,
    );
    await this.prisma.refreshToken.create({
      data: {
        user_id: user.id,
        token_hash: hashRefreshToken(refresh_token),
        expires_at: refresh_token_expires_at,
        created_by: user.id,
      },
    });

    return {
      access_token,
      access_token_expires_in: this.config.accessTtlSeconds,
      refresh_token,
      refresh_token_expires_at,
    };
  }
}

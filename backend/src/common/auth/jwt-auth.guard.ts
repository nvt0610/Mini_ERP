import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { RequestContext } from '../context/request-context';
import { AccessTokenPayload, AuthUser } from './auth-user';
import { IS_PUBLIC_KEY } from './public.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Chưa đăng nhập');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }

    // Kiểm tra lại user mỗi request (1 query theo khoá chính): user bị khoá, đổi mật khẩu
    // (token_version tăng) → token cũ hết hiệu lực NGAY; đổi role → áp dụng ngay.
    const current = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        enabled: true,
        token_version: true,
        roles: { select: { role: true } },
      },
    });
    if (!current || !current.enabled || current.token_version !== payload.tv) {
      throw new UnauthorizedException(
        'Phiên đăng nhập đã hết hiệu lực, hãy đăng nhập lại',
      );
    }

    const user: AuthUser = {
      id: payload.sub,
      roles: current.roles.map((r) => r.role),
    };
    req.user = user;
    RequestContext.setUser(user);
    return true;
  }
}

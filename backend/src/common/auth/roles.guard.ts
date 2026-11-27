import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { AuthUser } from './auth-user';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;

    const user = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>().user;
    if (!user) return false; // route @Public() không nên gắn @Roles()

    if (hasAnyRole(user.roles, required)) return true;
    throw new ForbiddenException('Không có quyền thực hiện thao tác này');
  }
}

export function hasAnyRole(userRoles: Role[], required: Role[]): boolean {
  return (
    userRoles.includes(Role.ADMIN) ||
    required.some((r) => userRoles.includes(r))
  );
}

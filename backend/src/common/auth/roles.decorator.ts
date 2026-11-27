import { SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';

export const ROLES_KEY = 'roles';

/**
 * Cho qua nếu user có ít nhất 1 role trong danh sách. ADMIN luôn qua.
 * Ma trận quyền: docs/MiniERP_Roles.md.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

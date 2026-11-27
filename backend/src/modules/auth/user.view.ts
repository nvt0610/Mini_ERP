import { ApiProperty } from '@nestjs/swagger';
import { Prisma, Role } from '@prisma/client';

/** Field user trả ra API — không bao giờ có password_hash. */
export const userSelect = {
  id: true,
  email: true,
  full_name: true,
  enabled: true,
  created_at: true,
  updated_at: true,
  roles: { select: { role: true }, orderBy: { role: 'asc' } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

/** User trả ra API. */
export class UserView {
  /** @example 3f2b8c1e-5a4d-4e7b-9c2a-1d6f0e8b7a90 */
  id!: string;

  /** @example kho@minierp.local */
  email!: string;

  /** @example Nguyễn Văn A */
  full_name!: string;

  /** false = đã bị khoá, không đăng nhập được */
  enabled!: boolean;

  @ApiProperty({
    enum: Role,
    enumName: 'Role',
    isArray: true,
    example: [Role.STOCK, Role.PURCHASE],
    description: 'Một user có thể có nhiều role (docs/MiniERP_Roles.md)',
  })
  roles!: Role[];

  created_at!: Date;

  updated_at!: Date;
}

/** Chỉ chép đúng field công khai — row có thêm password_hash cũng không lọt ra ngoài. */
export function toUserView(row: UserRow): UserView {
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    enabled: row.enabled,
    roles: row.roles.map((r) => r.role),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

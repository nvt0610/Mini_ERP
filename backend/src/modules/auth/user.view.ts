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

export interface UserView {
  id: string;
  email: string;
  full_name: string;
  enabled: boolean;
  roles: Role[];
  created_at: Date;
  updated_at: Date;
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

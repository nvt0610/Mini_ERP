import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { RequestContext } from '../../../common/context/request-context';
import { Paginated } from '../../../common/dto/pagination-query.dto';
import { PrismaService } from '../../../prisma/prisma.service';
import { hashPassword } from '../password';
import { toUserView, userSelect, UserView } from '../user.view';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(page: number, pageSize: number): Promise<Paginated<UserView>> {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        select: userSelect,
        orderBy: { created_at: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count(),
    ]);
    return { data: rows.map(toUserView), total, page, page_size: pageSize };
  }

  async get(id: string): Promise<UserView> {
    const row = await this.prisma.user.findUnique({
      where: { id },
      select: userSelect,
    });
    if (!row) throw new NotFoundException('Không tìm thấy user');
    return toUserView(row);
  }

  async create(dto: CreateUserDto): Promise<UserView> {
    const actor = RequestContext.userId;
    try {
      const row = await this.prisma.user.create({
        data: {
          email: dto.email,
          full_name: dto.full_name,
          password_hash: await hashPassword(dto.password),
          created_by: actor,
          updated_by: actor,
          roles: {
            create: dto.roles.map((role) => ({ role, created_by: actor })),
          },
        },
        select: userSelect,
      });
      return toUserView(row);
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(`Email ${dto.email} đã được dùng`);
      }
      throw e;
    }
  }

  /** Đổi tên / bật-tắt / gán role. Tắt user hoặc đổi role → thu hồi mọi refresh token của user đó. */
  async update(id: string, dto: UpdateUserDto): Promise<UserView> {
    const actor = RequestContext.userId;
    return this.prisma.$transaction(async (tx) => {
      // Khoá các ADMIN đang hoạt động: 2 request gỡ ADMIN song song không thể làm hệ thống mất ADMIN.
      await tx.$queryRaw`
        SELECT u.id FROM "user" u
        JOIN user_role r ON r.user_id = u.id AND r.role = 'ADMIN'
        WHERE u.enabled = true
        FOR UPDATE OF u`;

      const current = await tx.user.findUnique({
        where: { id },
        select: userSelect,
      });
      if (!current) throw new NotFoundException('Không tìm thấy user');

      await tx.user.update({
        where: { id },
        data: {
          full_name: dto.full_name,
          enabled: dto.enabled,
          updated_by: actor,
        },
      });

      const oldRoles = current.roles.map((r) => r.role);
      const newRoles = dto.roles;
      const rolesChanged =
        newRoles !== undefined && !sameRoles(oldRoles, newRoles);
      if (rolesChanged) {
        await tx.userRole.deleteMany({
          where: { user_id: id, role: { notIn: newRoles } },
        });
        await tx.userRole.createMany({
          data: newRoles
            .filter((role) => !oldRoles.includes(role))
            .map((role) => ({ user_id: id, role, created_by: actor })),
        });
      }

      const adminCount = await tx.user.count({
        where: { enabled: true, roles: { some: { role: Role.ADMIN } } },
      });
      if (adminCount === 0) {
        throw new ConflictException(
          'Hệ thống phải còn ít nhất 1 ADMIN đang hoạt động',
        );
      }

      const disabled = dto.enabled === false && current.enabled;
      if (disabled || rolesChanged) {
        await tx.refreshToken.updateMany({
          where: { user_id: id, revoked_at: null },
          data: { revoked_at: new Date() },
        });
      }

      const row = await tx.user.findUniqueOrThrow({
        where: { id },
        select: userSelect,
      });
      return toUserView(row);
    });
  }

  /** ADMIN đặt lại mật khẩu → thu hồi mọi phiên của user đó. */
  async setPassword(id: string, password: string): Promise<void> {
    const actor = RequestContext.userId;
    const exists = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Không tìm thấy user');
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: {
          password_hash: await hashPassword(password),
          token_version: { increment: 1 }, // access token cũ hết hiệu lực ngay
          updated_by: actor,
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { user_id: id, revoked_at: null },
        data: { revoked_at: new Date() },
      }),
    ]);
  }
}

function sameRoles(a: Role[], b: Role[]): boolean {
  return a.length === b.length && a.every((r) => b.includes(r));
}

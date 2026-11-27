import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationKind, Prisma, Role } from '@prisma/client';
import { RequestContext } from '../../common/context/request-context';
import { pageArgs } from '../../common/dto/list-query.dto';
import { Paginated } from '../../common/dto/pagination-query.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationListQueryDto } from './notification.dto';

export interface NotificationInput {
  kind: NotificationKind;
  title: string;
  ref_doctype: string;
  ref_id: string;
}

export type NotificationPage = Paginated<
  Prisma.NotificationGetPayload<object>
> & { unread_count: number };

/** Thông báo in-app (Overview 5.8): lưu bảng, frontend polling. */
@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Gửi cho mọi user đang hoạt động có ít nhất 1 role trong danh sách (+ ADMIN).
   * Bỏ qua user đã có thông báo CHƯA ĐỌC cùng loại & cùng chứng từ — không spam khi
   * tồn kho vẫn thấp qua nhiều lần xuất. Trả số thông báo đã tạo.
   */
  async notifyRoles(roles: Role[], n: NotificationInput): Promise<number> {
    const users = await this.prisma.user.findMany({
      where: {
        enabled: true,
        roles: { some: { role: { in: [Role.ADMIN, ...roles] } } },
        notifications: {
          none: { kind: n.kind, ref_id: n.ref_id, is_read: false },
        },
      },
      select: { id: true },
    });
    if (users.length === 0) return 0;
    const res = await this.prisma.notification.createMany({
      data: users.map((u) => ({ ...n, user_id: u.id })),
    });
    return res.count;
  }

  /** Thông báo của chính user đang đăng nhập, mới nhất trước. */
  async listMine(q: NotificationListQueryDto): Promise<NotificationPage> {
    const userId = RequestContext.userId!;
    const where: Prisma.NotificationWhereInput = {
      user_id: userId,
      ...(q.is_read !== undefined ? { is_read: q.is_read } : {}),
      ...(q.kind ? { kind: q.kind } : {}),
    };
    const [data, total, unread_count] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { created_at: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: { user_id: userId, is_read: false },
      }),
    ]);
    return { data, total, page: q.page, page_size: q.page_size, unread_count };
  }

  async markRead(id: string): Promise<void> {
    const res = await this.prisma.notification.updateMany({
      where: { id, user_id: RequestContext.userId! },
      data: { is_read: true, updated_by: RequestContext.userId },
    });
    // Thông báo của người khác cũng trả 404, không lộ là có tồn tại.
    if (res.count === 0)
      throw new NotFoundException('Không tìm thấy thông báo');
  }

  async markAllRead(): Promise<{ updated: number }> {
    const res = await this.prisma.notification.updateMany({
      where: { user_id: RequestContext.userId!, is_read: false },
      data: { is_read: true, updated_by: RequestContext.userId },
    });
    return { updated: res.count };
  }
}

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

export interface WriteErrorContext {
  /** Tên hiển thị, vd. "Kho" */
  label: string;
  op: 'create' | 'update' | 'delete';
  /** Bảng có cột disabled → gợi ý disable khi không xoá được */
  canDisable?: boolean;
}

/** Đổi lỗi Prisma khi ghi master data thành lỗi nghiệp vụ dễ hiểu. Luôn throw. */
export function throwWriteError(e: unknown, ctx: WriteErrorContext): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    switch (e.code) {
      case 'P2002':
        throw new ConflictException(`${ctx.label} đã tồn tại (trùng tên/mã)`);
      case 'P2025':
        throw new NotFoundException(`Không tìm thấy ${ctx.label}`);
      case 'P2003':
        if (ctx.op === 'delete') {
          throw new ConflictException(
            `${ctx.label} đã được dùng ở dữ liệu khác nên không xoá được` +
              (ctx.canDisable ? ' — hãy chuyển sang disabled' : ''),
          );
        }
        throw new BadRequestException(
          'Tham chiếu không tồn tại (kiểm tra các trường *_id)',
        );
    }
  }
  throw e;
}

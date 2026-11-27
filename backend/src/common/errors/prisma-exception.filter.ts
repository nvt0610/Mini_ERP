import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

/** Đổi lỗi Prisma thành HTTP, không lộ SQL/stack ra client. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(
    error: Prisma.PrismaClientKnownRequestError,
    host: ArgumentsHost,
  ): void {
    const res = host.switchToHttp().getResponse<Response>();
    const [status, message] = this.map(error);
    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(`${error.code}: ${error.message}`);
    }
    res.status(status).json({ statusCode: status, message });
  }

  private map(
    error: Prisma.PrismaClientKnownRequestError,
  ): [HttpStatus, string] {
    switch (error.code) {
      case 'P2002':
        return [HttpStatus.CONFLICT, 'Dữ liệu bị trùng (vi phạm unique)'];
      case 'P2025':
        return [HttpStatus.NOT_FOUND, 'Không tìm thấy bản ghi'];
      case 'P2003':
        return [HttpStatus.CONFLICT, 'Bản ghi đang được tham chiếu'];
      default:
        return [HttpStatus.INTERNAL_SERVER_ERROR, 'Lỗi cơ sở dữ liệu'];
    }
  }
}

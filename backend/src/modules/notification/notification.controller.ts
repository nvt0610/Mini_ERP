import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { ErrorResponse } from '../../common/dto/response.dto';
import { ApiCrudController } from '../../common/swagger/crud-docs';
import {
  MarkAllReadView,
  NotificationListQueryDto,
  NotificationPageView,
} from './notification.dto';
import { NotificationPage, NotificationService } from './notification.service';

/** Mọi user đã đăng nhập: chỉ thấy và đánh dấu thông báo của chính mình. */
@ApiCrudController('Notification')
@Controller('notifications')
export class NotificationController {
  constructor(private readonly s: NotificationService) {}

  @Get()
  @ApiOperation({
    summary: 'Thông báo của tôi (mới nhất trước) + số chưa đọc',
    description: 'Frontend polling định kỳ (không có WebSocket — Overview 4).',
  })
  @ApiOkResponse({ type: NotificationPageView })
  list(@Query() q: NotificationListQueryDto): Promise<NotificationPage> {
    return this.s.listMine(q);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đánh dấu tất cả đã đọc' })
  @ApiOkResponse({ type: MarkAllReadView })
  markAllRead(): Promise<{ updated: number }> {
    return this.s.markAllRead();
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Đánh dấu một thông báo đã đọc' })
  @ApiNoContentResponse({ description: 'Đã đánh dấu' })
  @ApiNotFoundResponse({
    type: ErrorResponse,
    description: 'Không có hoặc không phải của tôi',
  })
  async markRead(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.s.markRead(id);
  }
}

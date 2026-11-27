import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../common/auth/roles.decorator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ErrorResponse, UsersPage } from '../dto/auth-response.dto';
import { UserView } from '../user.view';
import { CreateUserDto, SetPasswordDto, UpdateUserDto } from './dto/user.dto';
import { UsersService } from './users.service';

/** Quản lý user — chỉ ADMIN (docs/MiniERP_Roles.md mục 4). */
@ApiTags('Users (ADMIN)')
@ApiBearerAuth('access-token')
@ApiBadRequestResponse({
  type: ErrorResponse,
  description: 'Dữ liệu gửi lên không hợp lệ',
})
@ApiUnauthorizedResponse({ type: ErrorResponse, description: 'Chưa đăng nhập' })
@ApiForbiddenResponse({ type: ErrorResponse, description: 'Không phải ADMIN' })
@Controller('users')
@Roles(Role.ADMIN)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách user (mới nhất trước)' })
  @ApiOkResponse({ type: UsersPage })
  list(@Query() q: PaginationQueryDto): Promise<UsersPage> {
    return this.users.list(q.page, q.page_size);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết user' })
  @ApiOkResponse({ type: UserView })
  @ApiNotFoundResponse({ type: ErrorResponse })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<UserView> {
    return this.users.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Tạo user, gán một hoặc nhiều role' })
  @ApiCreatedResponse({ type: UserView })
  @ApiConflictResponse({
    type: ErrorResponse,
    description: 'Email đã được dùng',
  })
  create(@Body() dto: CreateUserDto): Promise<UserView> {
    return this.users.create(dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Sửa tên, bật/tắt, gán lại role',
    description:
      'Chỉ gửi field cần đổi. Tắt user hoặc đổi role → thu hồi refresh token của user đó. Không được gỡ/tắt ADMIN cuối cùng.',
  })
  @ApiOkResponse({ type: UserView })
  @ApiNotFoundResponse({ type: ErrorResponse })
  @ApiConflictResponse({
    type: ErrorResponse,
    description: 'Thao tác làm hệ thống không còn ADMIN nào đang hoạt động',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserView> {
    return this.users.update(id, dto);
  }

  @Put(':id/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Đặt lại mật khẩu cho user',
    description: 'Mọi phiên đăng nhập của user đó bị thu hồi.',
  })
  @ApiNoContentResponse({ description: 'Đã đặt lại mật khẩu' })
  @ApiNotFoundResponse({ type: ErrorResponse })
  async setPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetPasswordDto,
  ): Promise<void> {
    await this.users.setPassword(id, dto.password);
  }
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { Public } from '../../common/auth/public.decorator';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { ErrorResponse, LoginResult, TokenPair } from './dto/auth-response.dto';
import { ChangePasswordDto, LoginDto, RefreshTokenDto } from './dto/auth.dto';
import { UserView } from './user.view';

@ApiTags('Auth')
@ApiBadRequestResponse({
  type: ErrorResponse,
  description: 'Dữ liệu gửi lên không hợp lệ',
})
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @UseGuards(ThrottlerGuard)
  @ApiTooManyRequestsResponse({
    type: ErrorResponse,
    description: 'Gọi quá nhiều lần trong 1 phút (AUTH_RATE_LIMIT, theo IP)',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đăng nhập',
    description:
      'Trả access token (15 phút) + refresh token (7 ngày). Sai email hay sai mật khẩu đều trả cùng lỗi 401.',
  })
  @ApiOkResponse({ type: LoginResult })
  @ApiUnauthorizedResponse({
    type: ErrorResponse,
    description: 'Sai email/mật khẩu hoặc tài khoản bị khoá',
  })
  login(@Body() dto: LoginDto): Promise<LoginResult> {
    return this.auth.login(dto.email, dto.password);
  }

  @Public()
  @Post('refresh')
  @UseGuards(ThrottlerGuard)
  @ApiTooManyRequestsResponse({
    type: ErrorResponse,
    description: 'Gọi quá nhiều lần trong 1 phút (AUTH_RATE_LIMIT, theo IP)',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Làm mới token',
    description:
      'Đổi refresh token lấy cặp token mới; token cũ hết hiệu lực. Dùng lại token đã đổi → thu hồi mọi phiên của user.',
  })
  @ApiOkResponse({ type: TokenPair })
  @ApiUnauthorizedResponse({
    type: ErrorResponse,
    description: 'Refresh token sai, hết hạn hoặc đã thu hồi',
  })
  refresh(@Body() dto: RefreshTokenDto): Promise<TokenPair> {
    return this.auth.refresh(dto.refresh_token);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Đăng xuất',
    description:
      'Thu hồi refresh token. Không cần access token (vẫn đăng xuất được khi access token đã hết hạn).',
  })
  @ApiNoContentResponse({ description: 'Đã thu hồi' })
  async logout(@Body() dto: RefreshTokenDto): Promise<void> {
    await this.auth.logout(dto.refresh_token);
  }

  @Get('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Thông tin user đang đăng nhập' })
  @ApiOkResponse({ type: UserView })
  @ApiUnauthorizedResponse({
    type: ErrorResponse,
    description: 'Chưa đăng nhập',
  })
  me(@CurrentUser() user: AuthUser): Promise<UserView> {
    return this.auth.me(user.id);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Đổi mật khẩu của chính mình',
    description: 'Đổi xong mọi phiên đăng nhập cũ (refresh token) bị thu hồi.',
  })
  @ApiNoContentResponse({ description: 'Đã đổi mật khẩu' })
  @ApiUnauthorizedResponse({
    type: ErrorResponse,
    description: 'Chưa đăng nhập hoặc mật khẩu hiện tại sai',
  })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    await this.auth.changePassword(
      user.id,
      dto.current_password,
      dto.new_password,
    );
  }
}

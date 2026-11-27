import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class LoginDto {
  /**
   * Không phân biệt hoa thường
   * @example admin@minierp.local
   */
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class RefreshTokenDto {
  /** refresh_token nhận được khi đăng nhập hoặc refresh */
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  refresh_token!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MaxLength(128)
  current_password!: string;

  /** Tối thiểu 8 ký tự */
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  new_password!: string;
}

export { normalizeEmail };

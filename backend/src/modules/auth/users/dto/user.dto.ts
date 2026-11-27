import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { normalizeEmail } from '../../dto/auth.dto';

export class CreateUserDto {
  /**
   * Lưu dạng chữ thường, không trùng
   * @example kho@minierp.local
   */
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  full_name!: string;

  /** Tối thiểu 8 ký tự */
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiProperty({
    enum: Role,
    enumName: 'Role',
    isArray: true,
    example: [Role.STOCK, Role.PURCHASE],
    description: 'Ít nhất 1 role, không trùng',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @ArrayMaxSize(4)
  @IsEnum(Role, { each: true })
  roles!: Role[];
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  full_name?: string;

  /** false = khoá tài khoản (thu hồi mọi phiên) */
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    enum: Role,
    enumName: 'Role',
    isArray: true,
    example: [Role.SALES],
    description: 'Danh sách role mới, thay toàn bộ role cũ',
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @ArrayMaxSize(4)
  @IsEnum(Role, { each: true })
  roles?: Role[];
}

export class SetPasswordDto {
  /** Mật khẩu mới, tối thiểu 8 ký tự */
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

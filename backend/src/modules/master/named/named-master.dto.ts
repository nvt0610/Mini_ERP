import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { trim } from '../../../common/validation/decimal';

export class CreateNamedDto {
  /** Tên, không trùng */
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  name!: string;
}

export class UpdateNamedDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  name?: string;

  /** Chỉ Warehouse có trường này */
  @IsOptional()
  @IsBoolean()
  disabled?: boolean;
}

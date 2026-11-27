import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { trim } from '../../../common/validation/decimal';

const PHONE = /^[0-9+()\-.\s]{6,20}$/;

class PartyContactDto {
  /** @example 0901234567 */
  @IsOptional()
  @Transform(trim)
  @Matches(PHONE, { message: 'phone không hợp lệ' })
  phone?: string;

  /** @example lienhe@congty.vn */
  @IsOptional()
  @Transform(trim)
  @IsEmail()
  @MaxLength(200)
  email?: string;
}

class PartyUpdateBase extends PartyContactDto {
  /** true = ngừng giao dịch (không chọn được khi lập chứng từ mới) */
  @IsOptional()
  @IsBoolean()
  disabled?: boolean;
}

export class CreateCustomerDto extends PartyContactDto {
  /** @example Công ty TNHH ABC */
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  customer_name!: string;
}

export class UpdateCustomerDto extends PartyUpdateBase {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  customer_name?: string;
}

export class CreateSupplierDto extends PartyContactDto {
  /** @example Nhà cung cấp XYZ */
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  supplier_name!: string;
}

export class UpdateSupplierDto extends PartyUpdateBase {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  supplier_name?: string;
}

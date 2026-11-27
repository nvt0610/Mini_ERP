import { applyDecorators, Type } from '@nestjs/common';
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
import { ErrorResponse, PageOf } from '../dto/response.dto';

/**
 * Bộ decorator Swagger dùng chung cho CRUD master data.
 * `writeRoles`: mô tả ai được ghi, hiện trong summary.
 */
export const ApiCrudController = (tag: string) =>
  applyDecorators(
    ApiTags(tag),
    ApiBearerAuth('access-token'),
    ApiUnauthorizedResponse({
      type: ErrorResponse,
      description: 'Chưa đăng nhập',
    }),
    ApiBadRequestResponse({
      type: ErrorResponse,
      description: 'Dữ liệu không hợp lệ',
    }),
  );

const forbidden = (writeRoles: string) =>
  ApiForbiddenResponse({
    type: ErrorResponse,
    description: `Chỉ ${writeRoles}`,
  });

export const ApiList = (view: Type<unknown>, label: string) =>
  applyDecorators(
    ApiOperation({ summary: `Danh sách ${label}` }),
    ApiOkResponse({ type: PageOf(view) }),
  );

export const ApiGetOne = (view: Type<unknown>, label: string) =>
  applyDecorators(
    ApiOperation({ summary: `Chi tiết ${label}` }),
    ApiOkResponse({ type: view }),
    ApiNotFoundResponse({ type: ErrorResponse }),
  );

export const ApiCreate = (
  view: Type<unknown>,
  label: string,
  writeRoles: string,
) =>
  applyDecorators(
    ApiOperation({ summary: `Tạo ${label} (${writeRoles})` }),
    ApiCreatedResponse({ type: view }),
    ApiConflictResponse({ type: ErrorResponse, description: 'Trùng tên/mã' }),
    forbidden(writeRoles),
  );

export const ApiUpdate = (
  view: Type<unknown>,
  label: string,
  writeRoles: string,
  description?: string,
) =>
  applyDecorators(
    ApiOperation({ summary: `Sửa ${label} (${writeRoles})`, description }),
    ApiOkResponse({ type: view }),
    ApiNotFoundResponse({ type: ErrorResponse }),
    ApiConflictResponse({ type: ErrorResponse }),
    forbidden(writeRoles),
  );

export const ApiRemove = (
  label: string,
  writeRoles: string,
  canDisable: boolean,
) =>
  applyDecorators(
    ApiOperation({
      summary: `Xoá ${label} (${writeRoles})`,
      description:
        'Chỉ xoá được khi chưa được dùng ở dữ liệu khác.' +
        (canDisable ? ' Đã dùng rồi thì chuyển sang disabled.' : ''),
    }),
    ApiNoContentResponse({ description: 'Đã xoá' }),
    ApiNotFoundResponse({ type: ErrorResponse }),
    ApiConflictResponse({ type: ErrorResponse, description: 'Đang được dùng' }),
    forbidden(writeRoles),
  );

export const rolesLabel = (roles: readonly string[]) =>
  [...new Set(['ADMIN', ...roles])].join(', ');

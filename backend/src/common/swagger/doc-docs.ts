import { applyDecorators, Type } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { ErrorResponse } from '../dto/response.dto';

/** Swagger cho các hành động chứng từ (submit, cancel, close, create-from...). */
export const ApiDocAction = (
  view: Type<unknown>,
  summary: string,
  description: string,
  created = false,
) =>
  applyDecorators(
    ApiOperation({ summary, description }),
    created
      ? ApiCreatedResponse({ type: view })
      : ApiOkResponse({ type: view }),
    ApiNotFoundResponse({ type: ErrorResponse }),
    ApiConflictResponse({
      type: ErrorResponse,
      description:
        'Sai trạng thái chứng từ / còn chứng từ sau / đã đủ số lượng',
    }),
  );

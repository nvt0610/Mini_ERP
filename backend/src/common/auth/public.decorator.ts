import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Route không cần đăng nhập (login, refresh, health). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

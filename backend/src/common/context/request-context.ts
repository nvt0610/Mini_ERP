import { AsyncLocalStorage } from 'node:async_hooks';
import { AuthUser } from '../auth/auth-user';

interface Store {
  user?: AuthUser;
}

const storage = new AsyncLocalStorage<Store>();

/**
 * Ngữ cảnh theo request (AsyncLocalStorage): user hiện tại cho created_by/updated_by.
 * Job nền chạy ngoài request → userId = null (user hệ thống).
 */
export const RequestContext = {
  run<T>(fn: () => T): T {
    return storage.run({}, fn);
  },
  setUser(user: AuthUser): void {
    const store = storage.getStore();
    if (store) store.user = user;
  },
  get user(): AuthUser | undefined {
    return storage.getStore()?.user;
  },
  get userId(): string | null {
    return storage.getStore()?.user?.id ?? null;
  },
};

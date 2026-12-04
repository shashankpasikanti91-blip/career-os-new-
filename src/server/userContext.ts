import { AsyncLocalStorage } from 'node:async_hooks';

export const DEFAULT_USER_ID = 'user-1';

const userStorage = new AsyncLocalStorage<string>();

export function getActiveUserId(): string {
  return userStorage.getStore() || DEFAULT_USER_ID;
}

export function runWithUserContext<T>(userId: string, fn: () => T): T {
  const normalized = normalizeUserId(userId);
  return userStorage.run(normalized, fn);
}

export function normalizeUserId(raw?: string | null): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return clean || DEFAULT_USER_ID;
}

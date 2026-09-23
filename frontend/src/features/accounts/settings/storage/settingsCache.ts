import { validateSettingsChanges, validateUserSettings } from '../validateUserSettings';
import type { SettingsChanges, UserSettingsV2 } from '../types';
export interface SettingsCache {
  cacheVersion: 2;
  serverSnapshot: UserSettingsV2;
  pending: SettingsChanges;
}
export interface CacheStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
export const cacheKey = (uid: string | null) => `planet.user-settings.v2:${uid === null ? 'guest' : 'user:' + uid}`;
export function loadSettingsCache(storage: CacheStorage | null, uid: string | null): SettingsCache | null {
  try {
    const json = storage?.getItem(cacheKey(uid));
    if (!json) return null;
    const data = JSON.parse(json) as SettingsCache;
    if (data.cacheVersion !== 2) return null;
    validateUserSettings(data.serverSnapshot); validateSettingsChanges(data.pending);
    return data;
  } catch { return null; }
}
export function saveSettingsCache(storage: CacheStorage | null, uid: string | null, data: SettingsCache): boolean {
  try { if (!storage) return false; storage.setItem(cacheKey(uid), JSON.stringify(data)); return true; } catch { return false; }
}
export function browserSettingsStorage(): CacheStorage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

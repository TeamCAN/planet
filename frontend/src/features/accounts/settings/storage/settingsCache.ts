import { normalizeUserSettings, validateSettingsChanges } from '../validateUserSettings';
import type { SettingsChanges, UserSettingsV2 } from '../types';
import { DEFAULT_MOBILE_LAYOUTS, SNOW_CONTROL_IDS, isCurrentEmberLayout, upgradeEmberSkills } from '@/features/ui/mobileLayout';

function upgradeMobileLayout(controls: unknown) {
  if (!controls || typeof controls !== 'object') return;
  const record = controls as Record<string, unknown>;
  const layout = record.mobileLayout;
  if (!layout || typeof layout !== 'object') return;
  const old = layout as Record<string, unknown>;
  // Shared single-layout format: keep the Snow positions.
  if (Object.hasOwn(old, 'stick')) {
    record.mobileLayout = {
      snow: Object.fromEntries(SNOW_CONTROL_IDS.map(id => [id, old[id]])),
      ember: structuredClone(DEFAULT_MOBILE_LAYOUTS.ember),
    };
    return;
  }
  if (Object.hasOwn(old, 'ember')) old.ember = upgradeEmberSkills(old.ember);
  // Ember buttons changed meaning with the battle-royale layout, so old positions cannot be carried over.
  if (Object.hasOwn(old, 'ember') && !isCurrentEmberLayout(old.ember)) {
    record.mobileLayout = { ...old, ember: structuredClone(DEFAULT_MOBILE_LAYOUTS.ember) };
  }
}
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
    upgradeMobileLayout(data.serverSnapshot?.controls);
    upgradeMobileLayout(data.pending?.controls);
    data.serverSnapshot = normalizeUserSettings(data.serverSnapshot); validateSettingsChanges(data.pending);
    return data;
  } catch { return null; }
}
export function saveSettingsCache(storage: CacheStorage | null, uid: string | null, data: SettingsCache): boolean {
  try { if (!storage) return false; storage.setItem(cacheKey(uid), JSON.stringify(data)); return true; } catch { return false; }
}
export function browserSettingsStorage(): CacheStorage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

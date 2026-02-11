import { firestoreService } from "@/shared/services/firestoreService";
import { defaultSettings } from "@/features/accounts/settings/constants";
import type { UserSettings } from "@/features/accounts/settings/types";

const settingsDb = firestoreService<UserSettings>("settings");

export const getSettings = async (uid: string): Promise<UserSettings> => {
  const data = await settingsDb.get(uid);
  return data ?? { ...defaultSettings };
};

export const saveSettings = async (uid: string, settings: UserSettings): Promise<void> => {
  const existing = await settingsDb.get(uid);
  const merged = existing ? { ...existing, ...settings, updatedAt: Date.now() } : { ...settings, updatedAt: Date.now() };
  await settingsDb.create(uid, merged);
};

export const updateSettings = async (uid: string, partial: Partial<UserSettings>): Promise<void> => {
  await settingsDb.update(uid, { ...partial, updatedAt: Date.now() });
};

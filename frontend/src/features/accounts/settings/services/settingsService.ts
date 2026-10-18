import { firestoreService } from "@/global/services/firestoreService";
import { defaultSettings } from "@/features/accounts/settings/constants";
import type { UserSettings } from "@/features/accounts/settings/types";

const settingsDb = firestoreService<UserSettings>("settings");

// Fetches a user's settings, falling back to defaults if none have been saved yet.
export const getSettings = async (uid: string): Promise<UserSettings> => {
  const data = await settingsDb.get(uid);
  return data ?? { ...defaultSettings };
};

// Creates settings for a new user or updates them if a record already exists.
export const saveSettings = async (uid: string, settings: UserSettings): Promise<void> => {
  const existing = await settingsDb.get(uid);
  if (existing) {
    await updateSettings(uid, settings);
  } else {
    await settingsDb.create(uid, { ...settings, updatedAt: Date.now() });
  }
};

export const updateSettings = async (uid: string, partial: Partial<UserSettings>): Promise<void> => {
  await settingsDb.update(uid, { ...partial, updatedAt: Date.now() });
};

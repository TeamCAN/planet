import { firestoreService } from "@/shared/services/firestoreService";
import { defaultSettings } from "@/features/settings/constants";
import type { UserSettings } from "@/features/settings/types";

const settingsDb = firestoreService<UserSettings>("settings");

export const getSettings = async (uid: string): Promise<UserSettings> => {
  const data = await settingsDb.get(uid);
  return data ?? { ...defaultSettings };
};

export const saveSettings = async (uid: string, settings: UserSettings): Promise<void> => {
  await settingsDb.create(uid, { ...settings, updatedAt: Date.now() });
};

export const updateSettings = async (uid: string, partial: Partial<UserSettings>): Promise<void> => {
  await settingsDb.update(uid, { ...partial, updatedAt: Date.now() });
};

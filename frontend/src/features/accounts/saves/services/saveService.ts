import { firestoreService } from "@/global/services/firestoreService";
import type { GameSaveData } from "@/features/accounts/saves/types";

const saveDb = firestoreService<GameSaveData>("saves");

export const getSaveData = async (uid: string): Promise<GameSaveData | null> => {
  return saveDb.get(uid);
};

// Creates or overwrites a user's save, merging onto any existing save and stamping the save time.
export const writeSaveData = async (uid: string, data: GameSaveData): Promise<void> => {
  const existing = await saveDb.get(uid);
  const merged = existing ? { ...existing, ...data, savedAt: Date.now() } : { ...data, savedAt: Date.now() };
  await saveDb.create(uid, merged);
};

export const updateSaveData = async (uid: string, partial: Partial<GameSaveData>): Promise<void> => {
  await saveDb.update(uid, { ...partial, savedAt: Date.now() });
};

export const deleteSaveData = async (uid: string): Promise<void> => {
  await saveDb.remove(uid);
};

import { firestoreService } from "@/shared/services/firestoreService";
import type { GameSaveData } from "@/features/saves/types";

const saveDb = firestoreService<GameSaveData>("saves");

export const getSaveData = async (uid: string): Promise<GameSaveData | null> => {
  return saveDb.get(uid);
};

export const writeSaveData = async (uid: string, data: GameSaveData): Promise<void> => {
  await saveDb.create(uid, { ...data, savedAt: Date.now() });
};

export const updateSaveData = async (uid: string, partial: Partial<GameSaveData>): Promise<void> => {
  await saveDb.update(uid, { ...partial, savedAt: Date.now() });
};

export const deleteSaveData = async (uid: string): Promise<void> => {
  await saveDb.remove(uid);
};

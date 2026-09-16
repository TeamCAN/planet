import { useCallback } from "react";
import { useAsyncAction } from "@/global/hooks/useAsyncAction";
import * as saveService from "@/features/accounts/saves/services/saveService";
import type { GameSaveData } from "@/features/accounts/saves/types";

// Provides CRUD operations for a user's game save data, keeping local state in sync after each mutation.
export const useSaveData = () => {
  const { data, loading, error, execute } = useAsyncAction<GameSaveData | null>();

  const loadSave = useCallback(
    (uid: string) => execute(() => saveService.getSaveData(uid)),
    [execute],
  );

  const writeSave = useCallback(
    (uid: string, saveData: GameSaveData) =>
      execute(async () => {
        await saveService.writeSaveData(uid, saveData);
        return saveService.getSaveData(uid);
      }),
    [execute],
  );

  const updateSave = useCallback(
    (uid: string, partial: Partial<GameSaveData>) =>
      execute(async () => {
        await saveService.updateSaveData(uid, partial);
        return saveService.getSaveData(uid);
      }),
    [execute],
  );

  const deleteSave = useCallback(
    (uid: string) =>
      execute(async () => {
        await saveService.deleteSaveData(uid);
        return null;
      }),
    [execute],
  );

  return { saveData: data, loading, error, loadSave, writeSave, updateSave, deleteSave };
};

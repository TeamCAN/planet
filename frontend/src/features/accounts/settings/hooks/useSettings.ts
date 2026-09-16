import { useCallback } from "react";
import { useAsyncAction } from "@/global/hooks/useAsyncAction";
import * as settingsService from "@/features/accounts/settings/services/settingsService";
import { useSettingsStore } from "@/features/accounts/settings/stores/useSettingsStore";
import type { UserSettings } from "@/features/accounts/settings/types";

// Loads/saves/updates a user's settings via the backend and keeps the settings store in sync.
export const useSettings = () => {
  const { loading, error, execute } = useAsyncAction<UserSettings>();
  const setStoreSettings = useSettingsStore((state) => state.setSettings);

  const loadSettings = useCallback(
    (uid: string) =>
      execute(async () => {
        const settings = await settingsService.getSettings(uid);
        setStoreSettings(settings);
        return settings;
      }),
    [execute, setStoreSettings],
  );

  const saveSettings = useCallback(
    (uid: string, settings: UserSettings) =>
      execute(async () => {
        await settingsService.saveSettings(uid, settings);
        setStoreSettings(settings);
        return settings;
      }),
    [execute, setStoreSettings],
  );

  const updateSettings = useCallback(
    (uid: string, partial: Partial<UserSettings>) =>
      execute(async () => {
        await settingsService.updateSettings(uid, partial);
        const updated = await settingsService.getSettings(uid);
        setStoreSettings(updated);
        return updated;
      }),
    [execute, setStoreSettings],
  );

  return { loading, error, loadSettings, saveSettings, updateSettings };
};

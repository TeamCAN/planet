import { create } from "zustand";
import { defaultSettings } from "@/features/settings/constants";
import type { UserSettings } from "@/features/settings/types";

interface SettingsState {
  settings: UserSettings;
  setSettings: (settings: UserSettings) => void;
  updateSettings: (partial: Partial<UserSettings>) => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: { ...defaultSettings },

  setSettings: (settings) => set(() => ({ settings })),

  updateSettings: (partial) =>
    set((state) => ({ settings: { ...state.settings, ...partial } })),
}));

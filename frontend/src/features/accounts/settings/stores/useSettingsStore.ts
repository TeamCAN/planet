import { create } from "zustand";
import { defaultSettings } from "@/features/accounts/settings/constants";
import type { UserSettings } from "@/features/accounts/settings/types";

interface SettingsState {
  settings: UserSettings;
  setSettings: (settings: UserSettings) => void;
  updateSettings: (partial: Partial<UserSettings>) => void;
}

// Global settings store, initialized with defaults until loaded/overwritten from the backend.
export const useSettingsStore = create<SettingsState>((set) => ({
  settings: { ...defaultSettings },

  setSettings: (settings) => set(() => ({ settings })),

  updateSettings: (partial) =>
    set((state) => ({ settings: { ...state.settings, ...partial } })),
}));

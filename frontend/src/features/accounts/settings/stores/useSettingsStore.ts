import { create } from 'zustand';
import { createDefaultSettings } from '../constants';
import { validateSettingsChanges } from '../validateUserSettings';
import type { AudioSettings, ControlSettings, SettingsChanges } from '../types';
type RuntimeSettings = { audio: AudioSettings; controls: ControlSettings };
interface SettingsState {
  settings: RuntimeSettings;
  userRevision: number;
  lastChange: SettingsChanges;
  hydrate: (settings: RuntimeSettings) => void;
  updateSettings: (partial: Omit<SettingsChanges, 'graphics'>) => void;
}
export const useSettingsStore = create<SettingsState>((set) => ({
  settings: { audio: createDefaultSettings().audio, controls: createDefaultSettings().controls },
  userRevision: 0, lastChange: {},
  hydrate: (settings) => set({ settings: structuredClone({ audio: settings.audio, controls: settings.controls }) }),
  updateSettings: (partial) => {
    validateSettingsChanges(partial);
    set(state => {
      const changes: SettingsChanges = {};
      for (const key of ['audio', 'controls'] as const) {
        const incoming = partial[key];
        if (!incoming) continue;
        const diff = Object.fromEntries(Object.entries(incoming).filter(([field, value]) =>
          (state.settings[key] as unknown as Record<string, unknown>)[field] !== value));
        if (Object.keys(diff).length) changes[key] = diff;
      }
      if (!Object.keys(changes).length) return state;
      return { settings: {
        audio: { ...state.settings.audio, ...changes.audio },
        controls: { ...state.settings.controls, ...changes.controls },
      }, lastChange: changes, userRevision: state.userRevision + 1 };
    });
  },
}));

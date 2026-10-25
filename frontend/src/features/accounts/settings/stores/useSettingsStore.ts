import { create } from 'zustand';
import { createDefaultSettings } from '../constants';
import { validateSettingsChanges } from '../validateUserSettings';
import type { SettingsChanges, UserSettingsV2 } from '../types';
type RuntimeSettings = Pick<UserSettingsV2, 'audio' | 'controls' | 'hud'>;
interface SettingsState {
  settings: RuntimeSettings;
  userRevision: number;
  lastChange: SettingsChanges;
  hydrate: (settings: RuntimeSettings) => void;
  updateSettings: (partial: Omit<SettingsChanges, 'graphics'>) => void;
}
export const useSettingsStore = create<SettingsState>((set) => ({
  settings: { audio: createDefaultSettings().audio, controls: createDefaultSettings().controls, hud: createDefaultSettings().hud },
  userRevision: 0, lastChange: {},
  hydrate: (settings) => set({ settings: structuredClone({ audio: settings.audio, controls: settings.controls, hud: settings.hud }) }),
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
      if (partial.hud?.rearView) {
        const diff = Object.fromEntries(Object.entries(partial.hud.rearView).filter(([field, value]) =>
          (state.settings.hud.rearView as unknown as Record<string, unknown>)[field] !== value));
        if (Object.keys(diff).length) changes.hud = { rearView: diff };
      }
      if (!Object.keys(changes).length) return state;
      return { settings: {
        audio: { ...state.settings.audio, ...changes.audio },
        controls: { ...state.settings.controls, ...changes.controls },
        hud: changes.hud ? { rearView: { ...state.settings.hud.rearView, ...changes.hud.rearView } } : state.settings.hud,
      }, lastChange: changes, userRevision: state.userRevision + 1 };
    });
  },
}));

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_APPEARANCE, normalizeAppearance, type CharacterAppearance } from '../customization';

export const useCharacterAppearanceStore = create<{
  appearance: CharacterAppearance;
  setAppearance: (patch: Partial<CharacterAppearance>) => void;
}>() (persist((set) => ({
  appearance: DEFAULT_APPEARANCE,
  setAppearance: (patch) => set((state) => ({ appearance: normalizeAppearance({ ...state.appearance, ...patch }) })),
}), {
  name: 'planet.character-appearance',
  partialize: (state) => ({ appearance: state.appearance }),
  merge: (saved, current) => ({ ...current, appearance: normalizeAppearance((saved as { appearance?: CharacterAppearance })?.appearance) }),
}));

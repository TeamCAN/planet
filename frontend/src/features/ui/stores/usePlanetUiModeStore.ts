import { create } from 'zustand';

export type PlanetUiMode = 'game' | 'development';

interface PlanetUiModeState {
  mode: PlanetUiMode;
  setMode: (mode: PlanetUiMode) => void;
  toggleMode: () => void;
}

// Temporary mode switch for separating player-facing HUD from development tools.
export const usePlanetUiModeStore = create<PlanetUiModeState>((set) => ({
  mode: 'game',
  setMode: (mode) => set({ mode }),
  toggleMode: () => set((state) => ({
    mode: state.mode === 'game' ? 'development' : 'game',
  })),
}));

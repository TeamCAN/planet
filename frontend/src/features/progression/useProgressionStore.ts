import { create } from 'zustand';
import type { ProgressionResult, ProgressionSnapshot } from './types';

export const initialProgression = (): ProgressionSnapshot => ({
  level: 1, experience: 0, experienceToNext: 20, pendingChoices: 0,
  upgradeRanks: {}, offer: null, revision: -1,
  stats: { maxHealth: 100, regeneration: 0, armor: 0, pickupRadius: 3.5, rifleDamage: 25,
    pistolDamage: 45, fireRateMultiplier: 1, reloadMultiplier: 1 },
  shieldCooldownMs: 0, shieldRemainingMs: 0,
});

interface ProgressionStore {
  snapshot: ProgressionSnapshot;
  open: boolean;
  awaiting: boolean;
  result: string;
  shieldReadyAt: number;
  shieldUntil: number;
  apply: (result: ProgressionResult) => void;
  reset: () => void;
}
export const useProgressionStore = create<ProgressionStore>((set, get) => ({
  snapshot: initialProgression(), open: false, awaiting: false, result: 'OK', shieldReadyAt: 0, shieldUntil: 0,
  apply: ({ state, result }) => {
    if (state.revision < get().snapshot.revision) return;
    set({ snapshot: state, awaiting: false, result,
      shieldReadyAt: performance.now() + state.shieldCooldownMs,
      shieldUntil: performance.now() + state.shieldRemainingMs,
      open: state.pendingChoices > 0 && get().open });
  },
  reset: () => set({ snapshot: initialProgression(), open: false, awaiting: false, result: 'OK', shieldReadyAt: 0, shieldUntil: 0 }),
}));

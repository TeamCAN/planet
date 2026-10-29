import { create } from 'zustand';
import type { Vector3 } from 'three';

export const PLAYER_HIT_DURATION_MS = 220;
export const PLAYER_HIT_FLASH_MS = 140;

export interface PlayerHit {
  direction: Vector3 | null;
  strength: number;
  createdAt: number;
}

interface PlayerHitState {
  hits: Record<string, PlayerHit>;
  push: (id: string, direction: Vector3 | null, damage: number) => void;
  remove: (id: string) => void;
  clear: () => void;
}

// One latest reaction per player: rapid fire cannot accumulate unbounded intensity or time.
export const usePlayerHitStore = create<PlayerHitState>((set) => ({
  hits: {},
  push: (id, direction, damage) => set(state => ({ hits: { ...state.hits,
    [id]: { direction: direction?.clone() ?? null,
      strength: Math.min(1, Math.max(0.35, damage / 30)), createdAt: performance.now() },
  } })),
  remove: id => set(state => {
    if (!state.hits[id]) return state;
    const hits = { ...state.hits };
    delete hits[id];
    return { hits };
  }),
  clear: () => set({ hits: {} }),
}));

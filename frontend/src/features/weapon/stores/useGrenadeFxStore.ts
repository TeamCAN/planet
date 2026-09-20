import { create } from "zustand";

export interface GrenadeExplosionFx {
  id: string;
  position: { x: number; y: number; z: number };
  receivedAt: number;
}

interface GrenadeFxState {
  explosions: GrenadeExplosionFx[];
  renderedAt: number;
  addExplosion: (position: GrenadeExplosionFx["position"]) => void;
  drainExpired: (now: number) => void;
  clear: () => void;
}

export const useGrenadeFxStore = create<GrenadeFxState>((set) => ({
  explosions: [],
  renderedAt: 0,
  addExplosion: (position) => set((state) => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
    return { explosions: [...state.explosions, { id, position, receivedAt: performance.now() }] };
  }),
  drainExpired: (now) => set((state) => {
    if (state.explosions.length === 0) return state;
    const explosions = state.explosions.filter((explosion) => now - explosion.receivedAt < 650);
    return { explosions, renderedAt: now };
  }),
  clear: () => set({ explosions: [], renderedAt: 0 }),
}));

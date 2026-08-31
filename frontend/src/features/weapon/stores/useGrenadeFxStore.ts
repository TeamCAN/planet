import { create } from "zustand";

export interface GrenadeExplosionFx {
  id: string;
  position: { x: number; y: number; z: number };
  receivedAt: number;
}

interface GrenadeFxState {
  explosions: GrenadeExplosionFx[];
  addExplosion: (position: GrenadeExplosionFx["position"]) => void;
  drainExpired: (now: number) => void;
  clear: () => void;
}

export const useGrenadeFxStore = create<GrenadeFxState>((set) => ({
  explosions: [],
  addExplosion: (position) => set((state) => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
    return { explosions: [...state.explosions, { id, position, receivedAt: performance.now() }] };
  }),
  drainExpired: (now) => set((state) => ({
    explosions: state.explosions.filter((explosion) => now - explosion.receivedAt < 650),
  })),
  clear: () => set({ explosions: [] }),
}));

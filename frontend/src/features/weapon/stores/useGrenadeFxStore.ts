import { create } from "zustand";

export const GRENADE_EXPLOSION_FX_MS = 650;

export interface GrenadeExplosionFx {
  id: string;
  position: { x: number; y: number; z: number };
  receivedAt: number;
  // 기본 폭발 대비 크기 배율
  scale: number;
}

interface GrenadeFxState {
  explosions: GrenadeExplosionFx[];
  addExplosion: (position: GrenadeExplosionFx["position"], scale?: number) => void;
  drainExpired: (now: number) => void;
  clear: () => void;
}

export const useGrenadeFxStore = create<GrenadeFxState>((set, get) => ({
  explosions: [],
  addExplosion: (position, scale = 1) => set((state) => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
    return { explosions: [...state.explosions, { id, position, receivedAt: performance.now(), scale }] };
  }),
  drainExpired: (now) => {
    const { explosions } = get();
    if (explosions.every((explosion) => now - explosion.receivedAt < GRENADE_EXPLOSION_FX_MS)) return;
    set({ explosions: explosions.filter((explosion) => now - explosion.receivedAt < GRENADE_EXPLOSION_FX_MS) });
  },
  clear: () => set({ explosions: [] }),
}));

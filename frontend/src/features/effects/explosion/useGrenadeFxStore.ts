import { create } from "zustand";

export const GRENADE_EXPLOSION_FX_MS = 1250;
export const GRENADE_EXPLOSION_FX_LIMIT = 8;

export interface GrenadeExplosionFx {
  id: string;
  position: { x: number; y: number; z: number };
  receivedAt: number;
  // 기본 폭발 대비 크기 배율
  scale: number;
  soundKind: "grenadeExplosion" | "rocketExplosion";
}

interface GrenadeFxState {
  explosions: GrenadeExplosionFx[];
  addExplosion: (position: GrenadeExplosionFx["position"], scale?: number, soundKind?: GrenadeExplosionFx["soundKind"]) => void;
  drainExpired: (now: number) => void;
  clear: () => void;
}

export const useGrenadeFxStore = create<GrenadeFxState>((set, get) => ({
  explosions: [],
  addExplosion: (position, scale = 1, soundKind = "grenadeExplosion") => set((state) => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
    return { explosions: [...state.explosions.slice(-(GRENADE_EXPLOSION_FX_LIMIT - 1)),
      { id, position: { ...position }, soundKind, receivedAt: performance.now(), scale: Number.isFinite(scale) ? Math.max(.1, scale) : 1 }] };
  }),
  drainExpired: (now) => {
    const { explosions } = get();
    if (explosions.every((explosion) => now - explosion.receivedAt < GRENADE_EXPLOSION_FX_MS)) return;
    set({ explosions: explosions.filter((explosion) => now - explosion.receivedAt < GRENADE_EXPLOSION_FX_MS) });
  },
  clear: () => set({ explosions: [] }),
}));

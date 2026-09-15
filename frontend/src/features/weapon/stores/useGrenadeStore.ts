import { create } from "zustand";
import type { ThrowableId } from "@/features/weapon/throwableDefs";

export interface GrenadeSpawnRequest {
  grenadeId: string;
  ownerPeerId: string;
  throwableId: ThrowableId;
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  remainingFuseMs: number;
  spawnedAt: number;
  isRemote: boolean;
}

interface GrenadeStoreState {
  grenades: Record<string, GrenadeSpawnRequest>;
  addGrenade: (request: GrenadeSpawnRequest) => void;
  removeGrenade: (grenadeId: string) => void;
  clear: () => void;
}

export const useGrenadeStore = create<GrenadeStoreState>((set) => ({
  grenades: {},
  addGrenade: (request) => set((state) => (
    state.grenades[request.grenadeId]
      ? state
      : { grenades: { ...state.grenades, [request.grenadeId]: request } }
  )),
  removeGrenade: (grenadeId) => set((state) => {
    if (!state.grenades[grenadeId]) return state;
    const next = { ...state.grenades };
    delete next[grenadeId];
    return { grenades: next };
  }),
  clear: () => set({ grenades: {} }),
}));

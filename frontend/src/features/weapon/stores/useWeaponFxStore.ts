import { create } from "zustand";
import type { WeaponFirePayload } from "@/features/network/types";

export interface WeaponFireFx extends WeaponFirePayload {
  remote: boolean;
  receivedAt: number;
}

export interface WeaponImpactFx {
  id: string;
  position: { x: number; y: number; z: number };
  receivedAt: number;
}

interface WeaponFxState {
  fires: WeaponFireFx[];
  impacts: WeaponImpactFx[];
  addFire: (payload: WeaponFirePayload, remote: boolean) => void;
  addImpact: (position: WeaponImpactFx["position"]) => void;
  drainExpired: (now: number) => void;
  clear: () => void;
}

export const useWeaponFxStore = create<WeaponFxState>((set) => ({
  fires: [],
  impacts: [],
  addFire: (payload, remote) => set((state) => ({
    fires: [...state.fires, { ...payload, remote, receivedAt: performance.now() }],
  })),
  addImpact: (position) => set((state) => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
    return {
      impacts: [...state.impacts, { id, position, receivedAt: performance.now() }],
    };
  }),
  drainExpired: (now) => set((state) => ({
    fires: state.fires.filter((fire) => now - fire.receivedAt < 140),
    impacts: state.impacts.filter((impact) => now - impact.receivedAt < 120),
  })),
  clear: () => set({ fires: [], impacts: [] }),
}));

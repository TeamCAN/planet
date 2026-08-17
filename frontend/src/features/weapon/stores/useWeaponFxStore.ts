import { create } from "zustand";
import type { WeaponFirePayload } from "@/features/network/types";

export interface WeaponFireFx extends WeaponFirePayload {
  remote: boolean;
  receivedAt: number;
}

interface WeaponFxState {
  fires: WeaponFireFx[];
  addFire: (payload: WeaponFirePayload, remote: boolean) => void;
  drainExpired: (now: number) => void;
  clear: () => void;
}

export const useWeaponFxStore = create<WeaponFxState>((set) => ({
  fires: [],
  addFire: (payload, remote) => set((state) => ({
    fires: [...state.fires, { ...payload, remote, receivedAt: performance.now() }],
  })),
  drainExpired: (now) => set((state) => ({
    fires: state.fires.filter((fire) => now - fire.receivedAt < 140),
  })),
  clear: () => set({ fires: [] }),
}));

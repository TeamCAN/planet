import { create } from "zustand";
import type { WeaponFirePayload } from "@/features/network/types";
import { getHitFeelSettings, HIT_FEEL_DECAL_LIMIT } from "@/features/weapon/hitFeelSettings";
import type { WeaponId } from "@/features/weapon/weaponDefs";

export type WeaponImpactKind = "surface" | "target";

export interface VectorPayload {
  x: number;
  y: number;
  z: number;
}

export interface WeaponFireFx extends WeaponFirePayload {
  remote: boolean;
  receivedAt: number;
}

export interface WeaponImpactFx {
  id: string;
  position: VectorPayload;
  normal: VectorPayload | null;
  weaponId: WeaponId;
  critical: boolean;
  kind: WeaponImpactKind;
  receivedAt: number;
}

export interface WeaponDecalFx {
  id: string;
  position: VectorPayload;
  normal: VectorPayload | null;
  weaponId: WeaponId;
  receivedAt: number;
}

interface WeaponFxState {
  frameTime: number;
  fires: WeaponFireFx[];
  impacts: WeaponImpactFx[];
  decals: WeaponDecalFx[];
  lastHitMarkerAt: number;
  lastHitKilled: boolean;
  addFire: (payload: WeaponFirePayload, remote: boolean) => void;
  addImpact: (
    position: VectorPayload,
    options?: {
      normal?: VectorPayload | null;
      weaponId?: WeaponId;
      critical?: boolean;
      kind?: WeaponImpactKind;
    },
  ) => void;
  addDecal: (position: VectorPayload, options?: { normal?: VectorPayload | null; weaponId?: WeaponId }) => void;
  markHit: (killed?: boolean) => void;
  drainExpired: (now: number) => void;
  clear: () => void;
}

export const useWeaponFxStore = create<WeaponFxState>((set) => ({
  frameTime: 0,
  fires: [],
  impacts: [],
  decals: [],
  lastHitMarkerAt: 0,
  lastHitKilled: false,
  addFire: (payload, remote) => set((state) => ({
    fires: [...state.fires, { ...payload, remote, receivedAt: performance.now() }],
  })),
  addImpact: (position, options = {}) => set((state) => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
    const weaponId = options.weaponId ?? "RIFLE";
    return {
      impacts: [
        ...state.impacts,
        {
          id,
          position,
          normal: options.normal ?? null,
          weaponId,
          critical: options.critical ?? false,
          kind: options.kind ?? "surface",
          receivedAt: performance.now(),
        },
      ],
    };
  }),
  addDecal: (position, options = {}) => set((state) => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
    const decals = [
      ...state.decals,
      {
        id,
        position,
        normal: options.normal ?? null,
        weaponId: options.weaponId ?? "RIFLE",
        receivedAt: performance.now(),
      },
    ];
    return {
      decals: decals.slice(Math.max(0, decals.length - HIT_FEEL_DECAL_LIMIT)),
    };
  }),
  markHit: (killed = false) => set({ lastHitMarkerAt: performance.now(), lastHitKilled: killed }),
  drainExpired: (now) => set((state) => ({
    frameTime: now,
    fires: state.fires.filter((fire) => now - fire.receivedAt < 140),
    impacts: state.impacts.filter((impact) => now - impact.receivedAt < getHitFeelSettings(impact.weaponId).impactMs),
    decals: state.decals.filter((decal) => now - decal.receivedAt < getHitFeelSettings(decal.weaponId).decalMs),
  })),
  clear: () => set({ fires: [], impacts: [], decals: [], lastHitMarkerAt: 0, lastHitKilled: false }),
}));

import { create } from "zustand";
import type { WeaponFirePayload } from "@/features/network/types";
import { getHitFeelSettings, HIT_FEEL_DECAL_LIMIT } from "@/features/weapon/hitFeelSettings";
import type { WeaponId } from "@/features/weapon/weaponDefs";

export const FIRE_FX_LIMIT = 128;
export const IMPACT_FX_LIMIT = 64;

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

export const useWeaponFxStore = create<WeaponFxState>((set, get) => {
  let expirySource: Pick<WeaponFxState, 'fires' | 'impacts' | 'decals'> | null = null;
  let nextExpiry = Infinity;
  let rifleSettings = getHitFeelSettings('RIFLE');
  let pistolSettings = getHitFeelSettings('PISTOL');
  let grenadeSettings = getHitFeelSettings('GRENADE');
  return {
    fires: [],
    impacts: [],
    decals: [],
    lastHitMarkerAt: 0,
    lastHitKilled: false,
    addFire: (payload, remote) => set((state) => ({
      fires: [...state.fires.slice(-(FIRE_FX_LIMIT - 1)), { ...payload, remote, receivedAt: performance.now() }],
    })),
    addImpact: (position, options = {}) => set((state) => {
      const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
      const weaponId = options.weaponId ?? "RIFLE";
      return {
        impacts: [
          ...state.impacts.slice(-(IMPACT_FX_LIMIT - 1)),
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
    drainExpired: (now) => {
      const state = get();
      if (state.fires !== expirySource?.fires || state.impacts !== expirySource.impacts || state.decals !== expirySource.decals
        || rifleSettings !== getHitFeelSettings('RIFLE') || pistolSettings !== getHitFeelSettings('PISTOL') || grenadeSettings !== getHitFeelSettings('GRENADE')) {
        expirySource = state;
        rifleSettings = getHitFeelSettings('RIFLE');
        pistolSettings = getHitFeelSettings('PISTOL');
        grenadeSettings = getHitFeelSettings('GRENADE');
        nextExpiry = Infinity;
        for (const fire of state.fires) nextExpiry = Math.min(nextExpiry, fire.receivedAt + 140);
        for (const impact of state.impacts) nextExpiry = Math.min(nextExpiry, impact.receivedAt + getHitFeelSettings(impact.weaponId).impactMs);
        for (const decal of state.decals) nextExpiry = Math.min(nextExpiry, decal.receivedAt + getHitFeelSettings(decal.weaponId).decalMs);
      }
      if (now < nextExpiry) return;
      set((state) => {
        const fires = state.fires.some(fire => now - fire.receivedAt >= 140)
          ? state.fires.filter(fire => now - fire.receivedAt < 140) : state.fires;
        const impacts = state.impacts.some(impact => now - impact.receivedAt >= getHitFeelSettings(impact.weaponId).impactMs)
          ? state.impacts.filter(impact => now - impact.receivedAt < getHitFeelSettings(impact.weaponId).impactMs) : state.impacts;
        const decals = state.decals.some(decal => now - decal.receivedAt >= getHitFeelSettings(decal.weaponId).decalMs)
          ? state.decals.filter(decal => now - decal.receivedAt < getHitFeelSettings(decal.weaponId).decalMs) : state.decals;
        return fires === state.fires && impacts === state.impacts && decals === state.decals
          ? state : { fires, impacts, decals };
      });
    },
    clear: () => set({ fires: [], impacts: [], decals: [], lastHitMarkerAt: 0, lastHitKilled: false }),
  };
});

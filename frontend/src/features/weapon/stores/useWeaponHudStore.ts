import { create } from "zustand";
import type { WeaponId } from "@/features/weapon/weaponDefs";
import { INFINITE_RESERVE_AMMO } from "@/features/weapon/weaponAmmo";

type WeaponHudAmmo =
  | { kind: "firearm"; magazineAmmo: number; reserveAmmo: number; magazineSize: number }
  | { kind: "throwable"; carryCount: number; maxCarryCount: number };

interface WeaponHudState {
  weaponId: WeaponId;
  label: string;
  ammo: WeaponHudAmmo;
  isReloading: boolean;
  isAiming: boolean;
  triggerHeld: boolean;
  reloadProgress: number;
  emptyClickUntil: number;
  // 보조무기 게이지(에너지 잔량, 과열도, 재사용 진행도, 0~1). locked면 과열로 발사가 막힌 상태다.
  gauge: { kind: "energy" | "heat" | "cooldown"; value: number; locked: boolean; remainingMs?: number } | null;
  setSnapshot: (snapshot: Omit<WeaponHudState, "setSnapshot" | "reset">) => void;
  reset: () => void;
}

const initialWeaponHudSnapshot = {
  weaponId: "RIFLE" as WeaponId,
  label: "Rifle",
  ammo: { kind: "firearm" as const, magazineAmmo: 24, reserveAmmo: INFINITE_RESERVE_AMMO, magazineSize: 24 },
  isReloading: false,
  isAiming: false,
  triggerHeld: false,
  reloadProgress: 0,
  emptyClickUntil: 0,
  gauge: null as WeaponHudState["gauge"],
};

export const useWeaponHudStore = create<WeaponHudState>((set) => ({
  ...initialWeaponHudSnapshot,
  setSnapshot: (snapshot) => set(state => {
    const ammo = snapshot.ammo.kind === 'firearm'
      ? { ...snapshot.ammo, magazineAmmo: Math.floor(snapshot.ammo.magazineAmmo) } : snapshot.ammo;
    const reloadProgress = Math.round(snapshot.reloadProgress * 100) / 100;
    const gauge = snapshot.gauge ? { ...snapshot.gauge, value: Math.round(snapshot.gauge.value * 100) / 100,
      remainingMs: snapshot.gauge.remainingMs ? Math.max(1, Math.round(snapshot.gauge.remainingMs / 100) * 100) : snapshot.gauge.remainingMs } : null;
    const sameAmmo = state.ammo.kind === 'firearm' && ammo.kind === 'firearm'
      ? state.ammo.magazineAmmo === ammo.magazineAmmo && state.ammo.reserveAmmo === ammo.reserveAmmo && state.ammo.magazineSize === ammo.magazineSize
      : state.ammo.kind === 'throwable' && ammo.kind === 'throwable' && state.ammo.carryCount === ammo.carryCount && state.ammo.maxCarryCount === ammo.maxCarryCount;
    const sameGauge = state.gauge === null || gauge === null ? state.gauge === gauge
      : state.gauge.kind === gauge.kind && state.gauge.value === gauge.value && state.gauge.locked === gauge.locked && state.gauge.remainingMs === gauge.remainingMs;
    if (sameAmmo && sameGauge && state.reloadProgress === reloadProgress && state.weaponId === snapshot.weaponId
      && state.label === snapshot.label && state.isReloading === snapshot.isReloading && state.isAiming === snapshot.isAiming
      && state.triggerHeld === snapshot.triggerHeld && state.emptyClickUntil === snapshot.emptyClickUntil) return state;
    return { ...snapshot, ammo, gauge, reloadProgress };
  }),
  reset: () => set(initialWeaponHudSnapshot),
}));

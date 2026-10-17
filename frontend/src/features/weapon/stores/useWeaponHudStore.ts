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
  setSnapshot: (snapshot) => set(snapshot),
  reset: () => set(initialWeaponHudSnapshot),
}));

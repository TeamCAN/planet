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
};

export const useWeaponHudStore = create<WeaponHudState>((set) => ({
  ...initialWeaponHudSnapshot,
  setSnapshot: (snapshot) => set(snapshot),
  reset: () => set(initialWeaponHudSnapshot),
}));

import { create } from "zustand";
import type { WeaponId } from "@/features/weapon/weaponDefs";

interface WeaponHudState {
  weaponId: WeaponId;
  label: string;
  magazineAmmo: number;
  reserveAmmo: number;
  magazineSize: number;
  isReloading: boolean;
  isAiming: boolean;
  triggerHeld: boolean;
  reloadProgress: number;
  emptyClickUntil: number;
  setSnapshot: (snapshot: Omit<WeaponHudState, "setSnapshot">) => void;
}

export const useWeaponHudStore = create<WeaponHudState>((set) => ({
  weaponId: "RIFLE",
  label: "Rifle",
  magazineAmmo: 24,
  reserveAmmo: Number.POSITIVE_INFINITY,
  magazineSize: 24,
  isReloading: false,
  isAiming: false,
  triggerHeld: false,
  reloadProgress: 0,
  emptyClickUntil: 0,
  setSnapshot: (snapshot) => set(snapshot),
}));

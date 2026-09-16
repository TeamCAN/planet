import { trait } from "koota";
import type { WeaponId } from "@/features/weapon/weaponDefs";
import { createInitialAmmoByWeaponId } from "@/features/weapon/weaponDefs";

export const WeaponRef = trait(() => ({
  currentWeaponId: "RIFLE" as WeaponId,
  isReloading: false,
  isAiming: false,
  reloadStartedAt: 0,
  fireCooldownUntil: 0,
  emptyClickUntil: 0,
  ammoByWeaponId: createInitialAmmoByWeaponId(),
  shotSequence: 0,
  lastConsumedTriggerSeq: 0,
  lastConsumedReloadSeq: 0,
  lastConsumedSwitchSeq: 0,
  triggerPressedThisFrame: false,
  triggerHeld: false,
  reloadPressedThisFrame: false,
  switchWeaponRequested: null as WeaponId | null,
  switchedWeaponThisFrame: false,
  aimHeld: false,
}));

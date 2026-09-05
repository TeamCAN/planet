import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { useWeaponInputStore } from "@/features/weapon/stores/useWeaponInputStore";

export function updateWeaponSwitchSystem(world: World) {
  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    if (!weapon.switchWeaponRequested) return;

    const switchedWeapon = weapon.currentWeaponId !== weapon.switchWeaponRequested;
    weapon.currentWeaponId = weapon.switchWeaponRequested;
    weapon.switchedWeaponThisFrame = switchedWeapon;
    weapon.isReloading = false;
    weapon.isAiming = false;
    useWeaponInputStore.getState().setAimHeld(false);
    weapon.reloadPressedThisFrame = false;
    weapon.fireCooldownUntil = performance.now();
  });
}

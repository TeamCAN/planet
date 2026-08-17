import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";

export function updateWeaponSwitchSystem(world: World) {
  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    if (!weapon.switchWeaponRequested) return;

    weapon.currentWeaponId = weapon.switchWeaponRequested;
    weapon.isReloading = false;
    weapon.isAiming = false;
    weapon.reloadPressedThisFrame = false;
    weapon.fireCooldownUntil = performance.now();
  });
}

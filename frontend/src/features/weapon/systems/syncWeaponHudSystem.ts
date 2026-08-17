import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { WEAPON_DEFS } from "@/features/weapon/weaponDefs";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";

export function syncWeaponHudSystem(world: World) {
  const now = performance.now();

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    const def = WEAPON_DEFS[weapon.currentWeaponId];
    const ammo = weapon.ammoByWeaponId[weapon.currentWeaponId];
    const reloadProgress = weapon.isReloading
      ? Math.min(1, (now - weapon.reloadStartedAt) / def.reloadTime)
      : 0;

    useWeaponHudStore.getState().setSnapshot({
      weaponId: weapon.currentWeaponId,
      label: def.label,
      magazineAmmo: ammo.magazineAmmo,
      reserveAmmo: ammo.reserveAmmo,
      magazineSize: def.magazineSize,
      isReloading: weapon.isReloading,
      isAiming: weapon.isAiming,
      triggerHeld: weapon.triggerHeld,
      reloadProgress,
      emptyClickUntil: weapon.emptyClickUntil,
    });
  });
}

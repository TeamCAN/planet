import type { World } from "koota";
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { isFirearmWeaponDefinition, WEAPON_DEFS } from "@/features/weapon/weaponDefs";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";

export function syncWeaponHudSystem(world: World) {
  const now = performance.now();

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    const def = WEAPON_DEFS[weapon.currentWeaponId];
    if (!isFirearmWeaponDefinition(def)) {
      let carryCount = 0;
      world.query(IsPlayer, ThrowableRef).updateEach(([, throwable]) => {
        carryCount = throwable.carryCount;
      });

      useWeaponHudStore.getState().setSnapshot({
        weaponId: weapon.currentWeaponId,
        label: def.label,
        ammo: { kind: "throwable", carryCount, maxCarryCount: def.maxCarryCount },
        isReloading: false,
        isAiming: weapon.isAiming,
        triggerHeld: weapon.triggerHeld,
        reloadProgress: 0,
        emptyClickUntil: weapon.emptyClickUntil,
      });
      return;
    }

    const ammo = weapon.ammoByWeaponId[weapon.currentWeaponId];
    const reloadProgress = weapon.isReloading
      ? Math.min(1, (now - weapon.reloadStartedAt) / (def.reloadTime * useProgressionStore.getState().snapshot.stats.reloadMultiplier))
      : 0;

    useWeaponHudStore.getState().setSnapshot({
      weaponId: weapon.currentWeaponId,
      label: def.label,
      ammo: {
        kind: "firearm",
        magazineAmmo: ammo.magazineAmmo,
        reserveAmmo: ammo.reserveAmmo,
        magazineSize: def.magazineSize,
      },
      isReloading: weapon.isReloading,
      isAiming: weapon.isAiming,
      triggerHeld: weapon.triggerHeld,
      reloadProgress,
      emptyClickUntil: weapon.emptyClickUntil,
    });
  });
}

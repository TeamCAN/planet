import type { World } from "koota";
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { getWeaponDef, isFirearmWeaponDefinition } from "@/features/weapon/weaponDefs";
import { canReloadAmmo, completeReloadAmmo } from "@/features/weapon/weaponAmmo";

interface ReloadState {
  isReloading: boolean;
  isAiming: boolean;
  reloadStartedAt: number;
}

function startReload(weapon: ReloadState, now: number) {
  weapon.isReloading = true;
  weapon.isAiming = false;
  weapon.reloadStartedAt = now;
}

export function updateReloadSystem(world: World) {
  const now = performance.now();

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    const def = getWeaponDef(weapon.currentWeaponId);
    if (!isFirearmWeaponDefinition(def)) return;

    const ammo = weapon.ammoByWeaponId[weapon.currentWeaponId];

    if (weapon.isReloading) weapon.isAiming = false;

    if (weapon.isReloading && now - weapon.reloadStartedAt >= def.reloadTime * useProgressionStore.getState().snapshot.stats.reloadMultiplier) {
      completeReloadAmmo(ammo, def, useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier);
      weapon.isReloading = false;
    }

    if (!weapon.reloadPressedThisFrame || weapon.isReloading || !canReloadAmmo(ammo, def, useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier)) return;

    startReload(weapon, now);
  });
}

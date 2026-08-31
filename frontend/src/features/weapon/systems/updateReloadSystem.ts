import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { isFirearmWeaponDefinition, WEAPON_DEFS } from "@/features/weapon/weaponDefs";

export function updateReloadSystem(world: World) {
  const now = performance.now();

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    const def = WEAPON_DEFS[weapon.currentWeaponId];
    if (!isFirearmWeaponDefinition(def)) return;

    const ammo = weapon.ammoByWeaponId[weapon.currentWeaponId];

    if (weapon.isReloading) weapon.isAiming = false;

    if (weapon.isReloading && now - weapon.reloadStartedAt >= def.reloadTime) {
      ammo.magazineAmmo = def.magazineSize;
      weapon.isReloading = false;
    }

    if (!weapon.reloadPressedThisFrame || weapon.isReloading || ammo.magazineAmmo >= def.magazineSize) return;

    weapon.isReloading = true;
    weapon.isAiming = false;
    weapon.reloadStartedAt = now;
  });
}

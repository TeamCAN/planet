import type { FirearmWeaponDefinition, WeaponAmmo } from "@/features/weapon/weaponDefs";

export const INFINITE_RESERVE_AMMO = -1;

export function isInfiniteReserveAmmo(reserveAmmo: number) {
  return reserveAmmo === INFINITE_RESERVE_AMMO;
}

export function canReloadAmmo(ammo: WeaponAmmo, def: FirearmWeaponDefinition) {
  return ammo.magazineAmmo < def.magazineSize
    && (isInfiniteReserveAmmo(ammo.reserveAmmo) || ammo.reserveAmmo > 0);
}

export function completeReloadAmmo(ammo: WeaponAmmo, def: FirearmWeaponDefinition) {
  if (!canReloadAmmo(ammo, def)) return;

  ammo.magazineAmmo = def.magazineSize;
  if (!isInfiniteReserveAmmo(ammo.reserveAmmo)) {
    ammo.reserveAmmo -= 1;
  }
}

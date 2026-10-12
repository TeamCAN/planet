import type { FirearmWeaponDefinition, WeaponAmmo } from "@/features/weapon/weaponDefs";

export const INFINITE_RESERVE_AMMO = -1;

export function isInfiniteReserveAmmo(reserveAmmo: number) {
  return reserveAmmo === INFINITE_RESERVE_AMMO;
}

export function canReloadAmmo(ammo: WeaponAmmo, def: FirearmWeaponDefinition) {
  // 재장전 시간이 없는 무기(에너지, 근접)는 재장전하지 않는다.
  return def.reloadTime > 0 && ammo.magazineAmmo < def.magazineSize
    && (isInfiniteReserveAmmo(ammo.reserveAmmo) || ammo.reserveAmmo > 0);
}

export function completeReloadAmmo(ammo: WeaponAmmo, def: FirearmWeaponDefinition) {
  if (!canReloadAmmo(ammo, def)) return;

  ammo.magazineAmmo = def.magazineSize;
  if (!isInfiniteReserveAmmo(ammo.reserveAmmo)) {
    ammo.reserveAmmo -= 1;
  }
}

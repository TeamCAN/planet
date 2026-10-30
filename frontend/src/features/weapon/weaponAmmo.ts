import type { FirearmWeaponDefinition, WeaponAmmo } from "@/features/weapon/weaponDefs";

export const INFINITE_RESERVE_AMMO = -1;

export function isInfiniteReserveAmmo(reserveAmmo: number) {
  return reserveAmmo === INFINITE_RESERVE_AMMO;
}

/** Scale each weapon's own base capacity; laser energy counts as ammo, melee does not. */
export function getMagazineSize(def: FirearmWeaponDefinition, multiplier = 1) {
  if ('dashDistance' in def && typeof def.dashDistance === 'number' && def.dashDistance > 0) return def.magazineSize;
  // Each rank is +20%. Small magazines still gain at least one round per rank:
  // otherwise a one-round RPG rounds to two at every rank from 1 through 5.
  const ranks = Math.max(0, Math.round((multiplier - 1) / .2));
  return Math.max(Math.ceil(def.magazineSize * multiplier), def.magazineSize + ranks);
}

export function canReloadAmmo(ammo: WeaponAmmo, def: FirearmWeaponDefinition, multiplier = 1) {
  // 재장전 시간이 없는 무기(에너지, 근접)는 재장전하지 않는다.
  return def.reloadTime > 0 && ammo.magazineAmmo < getMagazineSize(def, multiplier)
    && (isInfiniteReserveAmmo(ammo.reserveAmmo) || ammo.reserveAmmo > 0);
}

export function completeReloadAmmo(ammo: WeaponAmmo, def: FirearmWeaponDefinition, multiplier = 1) {
  if (!canReloadAmmo(ammo, def, multiplier)) return;

  ammo.magazineAmmo = getMagazineSize(def, multiplier);
  if (!isInfiniteReserveAmmo(ammo.reserveAmmo)) {
    ammo.reserveAmmo -= 1;
  }
}

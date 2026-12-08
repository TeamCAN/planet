import { sound } from '@/features/audio/sound';
import type { FirearmWeaponId, SecondaryWeaponId } from './weaponDefs';

/** Share the same sound selection for local attacks and received weapon events. */
export function playWeaponFireSound(
  weaponId: FirearmWeaponId,
  secondary: SecondaryWeaponId = 'PISTOL',
  position?: { x: number; y: number; z: number },
) {
  const laser = weaponId === 'PISTOL' && secondary === 'LASER';
  const katana = weaponId === 'PISTOL' && secondary === 'KATANA';
  return sound.play(laser ? 'laserFire' : katana ? 'katanaSwing' : 'weaponFire', {
    volume: laser ? .22 : katana ? .6 : .45,
    position,
    maxDistance: 250,
    distanceCurve: 'quadratic',
    cullOutsideRange: true,
  });
}

import * as THREE from "three";
import type { Character } from "@/core/traits/CharacterRef";
import { playerSettings } from "@/features/player/constants";

const _playerPosition = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _planarForward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

const hipOffset = new THREE.Vector3(
  playerSettings.weaponMuzzleOffsets.standing.hip.x,
  playerSettings.weaponMuzzleOffsets.standing.hip.y,
  playerSettings.weaponMuzzleOffsets.standing.hip.z,
);
const aimOffset = new THREE.Vector3(
  playerSettings.weaponMuzzleOffsets.standing.aim.x,
  playerSettings.weaponMuzzleOffsets.standing.aim.y,
  playerSettings.weaponMuzzleOffsets.standing.aim.z,
);
const proneHipOffset = new THREE.Vector3(
  playerSettings.weaponMuzzleOffsets.prone.hip.x,
  playerSettings.weaponMuzzleOffsets.prone.hip.y,
  playerSettings.weaponMuzzleOffsets.prone.hip.z,
);
const proneAimOffset = new THREE.Vector3(
  playerSettings.weaponMuzzleOffsets.prone.aim.x,
  playerSettings.weaponMuzzleOffsets.prone.aim.y,
  playerSettings.weaponMuzzleOffsets.prone.aim.z,
);

// Both firearm models end at local z = 0.84 + 0.03 (muzzle cap).
export const HELD_WEAPON_MUZZLE_LENGTH = 0.87;

// Direction the held weapon points: the body's heading with the aim pitch while it is carried
// on the body anchor, otherwise the raw aim direction.
export function getHeldWeaponForward(character: Character, target: THREE.Vector3) {
  _up.copy(character.up).normalize();
  target.copy(character.aimForward).normalize();
  if (target.lengthSq() < 0.000001) target.copy(character.planarForward).projectOnPlane(_up).normalize();
  if (target.lengthSq() < 0.000001) target.set(0, 0, -1).projectOnPlane(_up).normalize();
  if (!character.weaponAnchor) return target;

  _planarForward.copy(character.planarForward).projectOnPlane(_up).normalize();
  if (_planarForward.lengthSq() < 0.000001) return target;
  const pitchSin = THREE.MathUtils.clamp(target.dot(_up), -1, 1);
  return target
    .copy(_planarForward).multiplyScalar(Math.sqrt(1 - pitchSin * pitchSin))
    .addScaledVector(_up, pitchSin);
}

export function getHeldWeaponMuzzleWorldPosition(
  character: Character,
  isAiming: boolean,
  target: THREE.Vector3,
) {
  if (character.weaponAnchor) {
    getHeldWeaponForward(character, _forward);
    return character.weaponAnchor.getWorldPosition(target).addScaledVector(_forward, HELD_WEAPON_MUZZLE_LENGTH);
  }

  const offset = character.isProne
    ? (isAiming ? proneAimOffset : proneHipOffset)
    : (isAiming ? aimOffset : hipOffset);
  _playerPosition.copy(character.visualPosition);
  _up.copy(character.up).normalize();
  _forward.copy(character.aimForward).normalize();
  if (_forward.lengthSq() < 0.000001) _forward.copy(character.planarForward).projectOnPlane(_up).normalize();
  if (_forward.lengthSq() < 0.000001) _forward.set(0, 0, -1).projectOnPlane(_up).normalize();

  _planarForward.copy(_forward).projectOnPlane(_up).normalize();
  if (_planarForward.lengthSq() < 0.000001) _planarForward.copy(character.planarForward).projectOnPlane(_up).normalize();
  if (_planarForward.lengthSq() < 0.000001) _planarForward.set(0, 0, -1).projectOnPlane(_up).normalize();
  _right.crossVectors(_planarForward, _up).normalize();

  return target
    .copy(_playerPosition)
    .addScaledVector(_right, offset.x)
    .addScaledVector(_up, offset.y)
    .addScaledVector(_forward, offset.z);
}

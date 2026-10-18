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

export function getHeldWeaponMuzzleWorldPosition(
  character: Character,
  isAiming: boolean,
  target: THREE.Vector3,
) {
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

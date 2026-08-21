import * as THREE from "three";
import type { Character } from "@/core/traits/CharacterRef";

const _playerPosition = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _cameraForward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

const hipOffset = new THREE.Vector3(0.48, 1.15, 0.88);
const aimOffset = new THREE.Vector3(0.34, 1.24, 0.96);
const proneHipOffset = new THREE.Vector3(0.46, 0.58, 0.98);
const proneAimOffset = new THREE.Vector3(0.32, 0.64, 1.06);

export function getHeldWeaponMuzzleWorldPosition(
  character: Character,
  camera: THREE.Camera | null,
  isAiming: boolean,
  target: THREE.Vector3,
) {
  const offset = character.isProne
    ? (isAiming ? proneAimOffset : proneHipOffset)
    : (isAiming ? aimOffset : hipOffset);
  _playerPosition.copy(character.visualPosition);
  _up.copy(character.up).normalize();
  if (camera) {
    camera.getWorldDirection(_cameraForward);
    _forward.copy(_cameraForward).projectOnPlane(_up).normalize();
  } else {
    _forward.copy(character.planarForward).projectOnPlane(_up).normalize();
  }
  if (_forward.lengthSq() < 0.000001) _forward.set(0, 0, -1).projectOnPlane(_up).normalize();
  _right.crossVectors(_forward, _up).normalize();

  return target
    .copy(_playerPosition)
    .addScaledVector(_right, offset.x)
    .addScaledVector(_up, offset.y)
    .addScaledVector(_forward, offset.z);
}

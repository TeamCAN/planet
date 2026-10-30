import * as THREE from "three";
import type { Character } from "@/core/traits/CharacterRef";
import { playerSettings } from "@/features/player/constants";

const _planarForward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _throwDirection = new THREE.Vector3();

export interface GrenadeThrowKinematics {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
}

export interface GrenadeThrowKinematicsDefinition {
  throwSpeed: number;
  radius: number;
}

export function computeGrenadeThrowKinematics(
  character: Character,
  def: GrenadeThrowKinematicsDefinition,
  target: GrenadeThrowKinematics,
): GrenadeThrowKinematics {
  _up.copy(character.up).normalize();
  _throwDirection.copy(character.aimForward).normalize();
  if (_throwDirection.lengthSq() < 0.000001) {
    _throwDirection.copy(character.planarForward).projectOnPlane(_up).normalize();
  }
  if (_throwDirection.lengthSq() < 0.000001) {
    _throwDirection.set(0, 0, -1).projectOnPlane(_up).normalize();
  }

  // Preserve camera pitch, including throws directly down toward the feet.

  _planarForward.copy(_throwDirection).projectOnPlane(_up);
  if (_planarForward.lengthSq() < 0.000001) _planarForward.copy(character.planarForward);
  _planarForward.normalize();
  _right.crossVectors(_planarForward, _up).normalize();

  const offset = playerSettings.throwableMuzzleOffset;
  target.position.copy(character.visualPosition)
    .addScaledVector(_right, offset.x)
    .addScaledVector(_up, offset.y)
    .addScaledVector(_planarForward, offset.z + def.radius + 0.55);

  // throwUpAngle is intentionally ignored for camera-pitch-based throws.
  target.velocity.copy(_throwDirection).multiplyScalar(def.throwSpeed);
  return target;
}

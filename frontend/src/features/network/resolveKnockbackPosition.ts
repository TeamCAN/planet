import { Capsule, QueryFilterFlags } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Character } from '@/core/traits/CharacterRef';
import { planetSettings } from '@/features/planet/constants';
import { playerSettings } from '@/features/player/constants';
import type { NetworkTransform } from './types';

const terrainGroups = (0x8000 << 16) | 0x0001;
const rayStartRadius = planetSettings.radius + 150;
const standingShape = new Capsule(
  playerSettings.standingCollider.halfHeight,
  playerSettings.standingCollider.radius,
);
const up = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const worldUp = new THREE.Vector3(0, 1, 0);

export function resolveKnockbackPosition(character: Character, position: NetworkTransform['position']) {
  up.set(position.x, position.y, position.z).normalize();
  if (up.lengthSq() < 0.000001) return position;
  rotation.setFromUnitVectors(worldUp, up);
  const start = { x: up.x * rayStartRadius, y: up.y * rayStartRadius, z: up.z * rayStartRadius };
  const direction = { x: -up.x, y: -up.y, z: -up.z };
  const hit = character.world.castShape(
    start, rotation, direction, standingShape, 0.02, 300, true,
    QueryFilterFlags.EXCLUDE_SENSORS, terrainGroups,
    character.collider, character.rigidBody,
  );
  if (!hit) return position;
  const safeRadius = rayStartRadius - hit.time_of_impact;
  const requestedRadius = Math.hypot(position.x, position.y, position.z);
  if (requestedRadius >= safeRadius) return position;
  // 실제 로드된 지형에 캡슐이 닿기 전 위치로 넉백 목표점 보정
  return { x: up.x * safeRadius, y: up.y * safeRadius, z: up.z * safeRadius };
}

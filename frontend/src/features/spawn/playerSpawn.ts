import * as THREE from 'three';
import { Ray } from '@react-three/rapier/node_modules/@dimforge/rapier3d-compat';
import type { World as RapierWorld } from '@react-three/rapier/node_modules/@dimforge/rapier3d-compat';
import { COLLISION_GROUPS } from '@/global/constants';
import { planetSettings } from '@/features/planet/constants';
import type { NetworkTransform } from '@/features/network/types';
import Geometry from '@/features/planet/Geometry';
import { samplePlanetColliderSurface } from '@/features/planet/planetColliderGeometry';

export const PLAYER_SPAWN_RADIUS = 90;
export const PLAYER_SPAWN_SURFACE_OFFSET = 1.1;
const RAY_START_OFFSET = 150;

export type PlayerSpawnPosition = [number, number, number];

const _rayOrigin = new THREE.Vector3();
const _rayDirection = new THREE.Vector3();
const _hitPosition = new THREE.Vector3();

export function getRandomPlanetDirection(): THREE.Vector3 {
  const u = Math.random();
  const v = Math.random();
  const theta = 2 * Math.PI * u;
  const phi = Math.acos(2 * v - 1);

  return new THREE.Vector3(
    Math.sin(phi) * Math.cos(theta),
    Math.cos(phi),
    Math.sin(phi) * Math.sin(theta),
  );
}

export function getDirectionNearPlayer(
  anchorPosition: THREE.Vector3,
  spawnRadius = PLAYER_SPAWN_RADIUS,
): THREE.Vector3 {
  const anchorDirection = anchorPosition.clone().normalize();
  const helperAxis = Math.abs(anchorDirection.y) < 0.99
    ? new THREE.Vector3(0, 1, 0)
    : new THREE.Vector3(1, 0, 0);
  const tangentA = new THREE.Vector3().crossVectors(helperAxis, anchorDirection).normalize();
  const tangentB = new THREE.Vector3().crossVectors(anchorDirection, tangentA).normalize();
  const radius = spawnRadius * Math.sqrt(Math.random());
  const angle = Math.random() * Math.PI * 2;

  return anchorPosition.clone()
    .addScaledVector(tangentA, radius * Math.cos(angle))
    .addScaledVector(tangentB, radius * Math.sin(angle))
    .normalize();
}

export function pickSpawnDirection(existingPlayers: Record<string, NetworkTransform>): THREE.Vector3 {
  const playerPositions = Object.values(existingPlayers).map(({ position }) =>
    new THREE.Vector3(position.x, position.y, position.z),
  );

  if (playerPositions.length === 0) return getRandomPlanetDirection();

  const anchor = playerPositions[Math.floor(Math.random() * playerPositions.length)];
  return getDirectionNearPlayer(anchor);
}

export function resolveSpawnPosition(
  direction: THREE.Vector3,
  rapierWorld: RapierWorld,
  groundOnly = true,
): PlayerSpawnPosition | null {
  const unitDirection = direction.clone().normalize();

  _rayOrigin.copy(unitDirection).multiplyScalar(planetSettings.radius + RAY_START_OFFSET);
  _rayDirection.copy(unitDirection).negate();

  const ray = new Ray(_rayOrigin, _rayDirection);
  const hit = rapierWorld.castRay(
    ray,
    RAY_START_OFFSET * 2,
    true,
    undefined,
    groundOnly ? COLLISION_GROUPS.GROUND_RAY_FILTER : undefined,
  );
  if (!hit) return null;

  _hitPosition.copy(_rayOrigin).addScaledVector(_rayDirection, hit.timeOfImpact);
  _hitPosition.addScaledVector(unitDirection, PLAYER_SPAWN_SURFACE_OFFSET);
  return [_hitPosition.x, _hitPosition.y, _hitPosition.z];
}

export function resolveSpawnPositionFromTerrain(
  direction: THREE.Vector3,
): PlayerSpawnPosition | null {
  const unitDirection = direction.clone().normalize();
  const surfacePosition = samplePlanetColliderSurface(
    new Geometry().planetColliderTiles,
    unitDirection.toArray(),
    planetSettings.radius + RAY_START_OFFSET,
  );
  if (!surfacePosition) return null;
  _hitPosition.fromArray(surfacePosition).addScaledVector(
    unitDirection,
    PLAYER_SPAWN_SURFACE_OFFSET,
  );
  return [_hitPosition.x, _hitPosition.y, _hitPosition.z];
}

export function getFallbackSpawnPosition(direction: THREE.Vector3): PlayerSpawnPosition {
  const unitDirection = direction.clone().normalize();
  _hitPosition.copy(unitDirection).multiplyScalar(planetSettings.radius + RAY_START_OFFSET);
  return [_hitPosition.x, _hitPosition.y, _hitPosition.z];
}

export function getDefaultPlayerSpawnPosition(): PlayerSpawnPosition {
  return getFallbackSpawnPosition(new THREE.Vector3(0, 1, 0));
}

export function getRandomPlayerSpawnPosition(existingPlayers: Record<string, NetworkTransform>): PlayerSpawnPosition {
  return getFallbackSpawnPosition(pickSpawnDirection(existingPlayers));
}

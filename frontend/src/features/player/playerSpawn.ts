import * as THREE from 'three';
import Geometry from '@/features/planet/Geometry';
import { planetSettings } from '@/features/planet/constants';
import type { NetworkTransform } from '@/features/network/types';

export const PLAYER_SPAWN_RADIUS = 90;
export const PLAYER_SPAWN_SURFACE_OFFSET = 1.1;

export type PlayerSpawnPosition = [number, number, number];

const DEFAULT_SPAWN_DIRECTION = new THREE.Vector3(0, 1, 0);
const _vertex = new THREE.Vector3();

export function getDefaultPlayerSpawnPosition(): PlayerSpawnPosition {
  return getSurfaceSpawnPosition(DEFAULT_SPAWN_DIRECTION);
}

export function getRandomPlayerSpawnPosition(
  existingPlayers: Record<string, NetworkTransform>,
  spawnRadius = PLAYER_SPAWN_RADIUS,
): PlayerSpawnPosition {
  const centers = Object.values(existingPlayers).map(({ position }) =>
    new THREE.Vector3(position.x, position.y, position.z),
  );

  if (centers.length === 0) return getDefaultPlayerSpawnPosition();

  const radiusSq = spawnRadius * spawnRadius;
  const candidates: THREE.Vector3[] = [];

  for (const chunk of new Geometry().snowyPlanetGeometry) {
    const position = chunk.attributes.position;

    for (let i = 0; i < position.count; i += 1) {
      _vertex.fromBufferAttribute(position, i);

      for (const center of centers) {
        if (center.distanceToSquared(_vertex) <= radiusSq) {
          candidates.push(toSpawnHeight(_vertex));
          break;
        }
      }
    }
  }

  if (candidates.length === 0) return getDefaultPlayerSpawnPosition();

  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index].toArray() as PlayerSpawnPosition;
}

function getSurfaceSpawnPosition(direction: THREE.Vector3): PlayerSpawnPosition {
  const targetDirection = direction.clone().normalize();
  let bestDot = -Infinity;
  let bestVertex: THREE.Vector3 | null = null;

  for (const chunk of new Geometry().snowyPlanetGeometry) {
    const position = chunk.attributes.position;

    for (let i = 0; i < position.count; i += 1) {
      _vertex.fromBufferAttribute(position, i);

      const dot = _vertex.clone().normalize().dot(targetDirection);
      if (dot > bestDot) {
        bestDot = dot;
        bestVertex = _vertex.clone();
      }
    }
  }

  return (bestVertex ? toSpawnHeight(bestVertex) : targetDirection.multiplyScalar(planetSettings.radius + PLAYER_SPAWN_SURFACE_OFFSET))
    .toArray() as PlayerSpawnPosition;
}

function toSpawnHeight(surfacePoint: THREE.Vector3) {
  return surfacePoint.clone().addScaledVector(surfacePoint.clone().normalize(), PLAYER_SPAWN_SURFACE_OFFSET);
}

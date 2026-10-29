import * as THREE from 'three';
import { Ray } from '@dimforge/rapier3d-compat';
import type { World as RapierWorld } from '@dimforge/rapier3d-compat';
import { COLLISION_GROUPS } from '@/global/constants';
import { planetSettings } from '@/features/planet/constants';
import type { NetworkTransform } from '@/features/network/types';
import Geometry from '@/features/planet/Geometry';
import { samplePlanetColliderSurface } from '@/features/planet/planetColliderGeometry';
import { BiomeId } from '@/features/biome';
import { getSharedTerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import { getEmberTerrainChunks } from '@/features/planet/ember/emberTerrain';
import { playerSettings } from '@/features/player/constants';

export const PLAYER_SPAWN_RADIUS = 90;
export const PLAYER_SPAWN_SURFACE_OFFSET = 1.1;
/** Extra clearance beyond the 1-unit capsule half-extent for initial landing. */
export const PLAYER_LANDING_CLEARANCE = 0.9;
const RAY_START_OFFSET = 150;
const MAX_RANDOM_LAND_ATTEMPTS = 64;
const MAX_SNOW_FALLBACK_SAMPLES = 512;
const MIN_SNOW_WATER_CLEARANCE = 3;
const MIN_EMBER_WATER_CLEARANCE = 6;
const GUARANTEED_LAND_DIRECTIONS = [
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(1, 0.1, 0).normalize(),
  new THREE.Vector3(-1, -0.2, 0.1).normalize(),
] as const;

export type PlayerSpawnPosition = [number, number, number];
export interface PlannedPlayerSpawn {
  direction: PlayerSpawnPosition;
  position: PlayerSpawnPosition;
}
export type PlayerSpawnPlanner = (
  existingPlayers: Record<string, NetworkTransform>,
  useNetworkSpawn: boolean,
) => PlannedPlayerSpawn;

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

function resolveLandSpawn(direction: THREE.Vector3, requiredBiome?: BiomeId): PlannedPlayerSpawn | null {
  const unitDirection = direction.clone().normalize();
  const sample = getSharedTerrainSurfaceIndex(new Geometry().snowyPlanetGeometry).sample(
    unitDirection.x,
    unitDirection.y,
    unitDirection.z,
    planetSettings.radius + RAY_START_OFFSET,
  );
  if (!sample || sample.biomeId === BiomeId.Underwater
    || (requiredBiome !== undefined && sample.biomeId !== requiredBiome)) return null;
  if (requiredBiome === BiomeId.Snow
    && Math.hypot(...sample.position) < planetSettings.radius + planetSettings.seaLevel + MIN_SNOW_WATER_CLEARANCE) return null;

  const terrainPosition = new THREE.Vector3(...sample.position)
    .addScaledVector(unitDirection, PLAYER_SPAWN_SURFACE_OFFSET)
    .toArray();

  const position = new THREE.Vector3(...terrainPosition)
    .addScaledVector(unitDirection, PLAYER_LANDING_CLEARANCE)
    .toArray();
  return { direction: unitDirection.toArray(), position };
}

/** Select a terrain-backed point that is guaranteed to be above the water mesh. */
export function planLandSpawn(
  existingPlayers: Record<string, NetworkTransform>,
  useNetworkSpawn: boolean,
): PlannedPlayerSpawn {
  for (let attempt = 0; attempt < MAX_RANDOM_LAND_ATTEMPTS; attempt++) {
    const direction = useNetworkSpawn
      ? pickSpawnDirection(existingPlayers)
      : getRandomPlanetDirection();
    const planned = resolveLandSpawn(direction);
    if (planned) return planned;
  }

  // These match known mountain centres in Geometry and provide a deterministic
  // fallback if random samples repeatedly land in the ocean.
  for (const direction of GUARANTEED_LAND_DIRECTIONS) {
    const planned = resolveLandSpawn(direction);
    if (planned) return planned;
  }

  throw new Error('[PlayerSpawn] 육지 생성 지점을 찾지 못했습니다.');
}

// 다른 플레이어 근처 → 무작위 → 전역 탐색 순으로 resolve가 허용하는 지점을 찾는다
function planRestrictedSpawn(
  resolve: (direction: THREE.Vector3) => PlannedPlayerSpawn | null,
  existingPlayers: Record<string, NetworkTransform>,
  useNetworkSpawn: boolean,
): PlannedPlayerSpawn | null {
  for (let attempt = 0; attempt < MAX_RANDOM_LAND_ATTEMPTS; attempt++) {
    const direction = useNetworkSpawn
      ? pickSpawnDirection(existingPlayers)
      : getRandomPlanetDirection();
    const planned = resolve(direction);
    if (planned) return planned;
  }

  for (let attempt = 0; attempt < MAX_RANDOM_LAND_ATTEMPTS; attempt++) {
    const planned = resolve(getRandomPlanetDirection());
    if (planned) return planned;
  }

  // 무작위 후보가 모두 실패해도 물이나 다른 바이옴으로 내려가지 않도록 전역 탐색
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let index = 0; index < MAX_SNOW_FALLBACK_SAMPLES; index++) {
    const y = 1 - 2 * (index + 0.5) / MAX_SNOW_FALLBACK_SAMPLES;
    const radial = Math.sqrt(1 - y * y);
    const angle = index * goldenAngle;
    const planned = resolve(new THREE.Vector3(
      radial * Math.cos(angle), y, radial * Math.sin(angle),
    ));
    if (planned) return planned;
  }

  return null;
}

export function planSnowRespawn(
  existingPlayers: Record<string, NetworkTransform>,
  useNetworkSpawn: boolean,
): PlannedPlayerSpawn {
  const planned = planRestrictedSpawn(
    direction => resolveLandSpawn(direction, BiomeId.Snow),
    existingPlayers,
    useNetworkSpawn,
  );
  if (planned) return planned;

  throw new Error('[PlayerSpawn] SNOW 바이옴 리스폰 지점을 찾지 못했습니다.');
}

function resolveEmberSpawn(direction: THREE.Vector3): PlannedPlayerSpawn | null {
  const unitDirection = direction.clone().normalize();
  // Use the same triangles as Rapier, not the analytic height between vertices.
  const sample = getSharedTerrainSurfaceIndex(getEmberTerrainChunks()).sample(
    unitDirection.x, unitDirection.y, unitDirection.z,
    planetSettings.radius + RAY_START_OFFSET,
  );
  if (!sample) return null;
  const elevation = Math.hypot(...sample.position) - planetSettings.radius;
  if (elevation <= planetSettings.seaLevel + MIN_EMBER_WATER_CLEARANCE) return null;

  const normalUp = new THREE.Vector3(...sample.normal).dot(unitDirection);
  if (normalUp < Math.cos(playerSettings.controller.maxSlopeClimbAngle)) return null;

  // Preserve normal clearance on slopes for the entire standing capsule,
  // including its initial orientation before alignment with planetary gravity.
  const clearance = Math.max(PLAYER_SPAWN_SURFACE_OFFSET,
    playerSettings.standingCollider.halfHeight + playerSettings.standingCollider.radius)
    + PLAYER_LANDING_CLEARANCE;
  const position = new THREE.Vector3(...sample.position)
    .addScaledVector(unitDirection, clearance / normalUp)
    .toArray();
  return { direction: unitDirection.toArray(), position };
}

/** Ember 지형은 별도 프로필이라 Snow 지형 인덱스 대신 고도 함수로 육지를 고른다. */
export function planEmberSpawn(
  _existingPlayers: Record<string, NetworkTransform>,
  _useNetworkSpawn: boolean,
): PlannedPlayerSpawn {
  // Entry and respawn sample the whole planet, even when peers are already online.
  const planned = planRestrictedSpawn(resolveEmberSpawn, {}, false);
  if (planned) return planned;

  throw new Error('[PlayerSpawn] Ember 육지 생성 지점을 찾지 못했습니다.');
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

/** Resolve the exact spawn used by both the landing camera and player creation. */
export function planPlayerSpawn(
  existingPlayers: Record<string, NetworkTransform>,
  useNetworkSpawn: boolean,
): PlannedPlayerSpawn {
  return planLandSpawn(existingPlayers, useNetworkSpawn);
}

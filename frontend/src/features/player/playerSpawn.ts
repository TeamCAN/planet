import * as THREE from 'three';
import { Ray } from '@react-three/rapier/node_modules/@dimforge/rapier3d-compat';
import type { World as RapierWorld } from '@react-three/rapier/node_modules/@dimforge/rapier3d-compat';
import { planetSettings } from '@/features/planet/constants';
import { COLLISION_GROUPS } from '@/global/constants';
import type { NetworkTransform } from '@/features/network/types';

// How far (world units) a network spawn may land from the anchor player.
export const PLAYER_SPAWN_RADIUS = 60;
export const PLAYER_SPAWN_SURFACE_OFFSET = 1.1;
// The ray starts this far above the nominal planet radius and casts straight down toward the
// center. Must clear the tallest possible terrain point, or the ray can start inside solid
// geometry and return a bogus/too-low hit. Worst case is roughly
// mountainHeight * ((1 - mountainScaleFactor) / 0.15)^12 + baseNoiseAmplitude — around 87 units
// with the current planet constants (see terrainElevation.ts's getMountainHeight) — plus margin.
const RAY_START_OFFSET = 150;

export type PlayerSpawnPosition = [number, number, number];

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _hitPos = new THREE.Vector3();

// Resolves a spawn direction into an actual position on the real physics terrain by raycasting
// straight down onto the ground trimesh collider (same technique as ItemSpawner.tsx), instead of
// re-deriving the terrain height from the noise formula — that analytical copy can drift from
// what the actual collision mesh renders, which is what was causing spawns to land underground.
// Returns null if no ground collider answered the ray (e.g. terrain hasn't finished loading yet).
export function resolveSpawnPosition(direction: THREE.Vector3, rapierWorld: RapierWorld): PlayerSpawnPosition | null {
  const dir = direction.clone().normalize();

  _rayOrigin.copy(dir).multiplyScalar(planetSettings.radius + RAY_START_OFFSET);
  _rayDir.copy(dir).negate();

  const ray = new Ray(_rayOrigin, _rayDir);
  const hit = rapierWorld.castRay(ray, RAY_START_OFFSET * 2, true, undefined, COLLISION_GROUPS.GROUND_RAY_FILTER);
  if (!hit) return null;

  _hitPos.copy(_rayOrigin).addScaledVector(_rayDir, hit.timeOfImpact);
  _hitPos.addScaledVector(dir, PLAYER_SPAWN_SURFACE_OFFSET);
  return [_hitPos.x, _hitPos.y, _hitPos.z];
}

// Last-resort position when the ground collider never answers the raycast in time (e.g. terrain
// still loading after several seconds). Not terrain-accurate — just far enough out that the
// player doesn't spawn underground — so the player at least appears instead of staying invisible.
export function getFallbackSpawnPosition(direction: THREE.Vector3): PlayerSpawnPosition {
  const dir = direction.clone().normalize();
  _hitPos.copy(dir).multiplyScalar(planetSettings.radius + RAY_START_OFFSET);
  return [_hitPos.x, _hitPos.y, _hitPos.z];
}

// Uniformly random direction anywhere on the planet. See
// https://mathworld.wolfram.com/SpherePointPicking.html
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

// A direction offset from an existing player's actual position by up to `spawnRadius` world
// units (not an angle derived from the planet's radius), so the radius always means "this many
// world units from that player" regardless of planet size.
export function getDirectionNearPlayer(anchorPos: THREE.Vector3, spawnRadius = PLAYER_SPAWN_RADIUS): THREE.Vector3 {
  const anchorDir = anchorPos.clone().normalize();

  const useY = Math.abs(anchorDir.y) < 0.99;
  const helper = useY ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const tangentA = new THREE.Vector3().crossVectors(helper, anchorDir).normalize();
  const tangentB = new THREE.Vector3().crossVectors(anchorDir, tangentA);

  const r = spawnRadius * Math.sqrt(Math.random());
  const theta = Math.random() * Math.PI * 2;

  return anchorPos.clone()
    .addScaledVector(tangentA, r * Math.cos(theta))
    .addScaledVector(tangentB, r * Math.sin(theta))
    .normalize();
}

// Picks a direction: near a random existing player if any are connected, otherwise anywhere on
// the planet. Does not resolve terrain height — pair with resolveSpawnPosition.
export function pickSpawnDirection(existingPlayers: Record<string, NetworkTransform>): THREE.Vector3 {
  const centers = Object.values(existingPlayers).map(({ position }) =>
    new THREE.Vector3(position.x, position.y, position.z),
  );

  if (centers.length === 0) return getRandomPlanetDirection();

  const anchor = centers[Math.floor(Math.random() * centers.length)];
  return getDirectionNearPlayer(anchor);
}

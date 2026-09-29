import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BiomeId } from '@/features/biome';
import Geometry from '@/features/planet/Geometry';
import { planetSettings } from '@/features/planet/constants';
import { TerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import { planSnowRespawn } from '@/features/spawn/playerSpawn';
import type { NetworkTransform } from '@/features/network/types';

const surface = new TerrainSurfaceIndex(new Geometry().snowyPlanetGeometry);
const rayStartRadius = planetSettings.radius + 150;

function assertSnowPlan(plan: ReturnType<typeof planSnowRespawn>) {
  const direction = new THREE.Vector3(...plan.direction);
  const sample = surface.sample(direction.x, direction.y, direction.z, rayStartRadius);
  assert.ok(sample);
  assert.equal(sample.biomeId, BiomeId.Snow);
  assert.ok(new THREE.Vector3(...sample.position).length()
    >= planetSettings.radius + planetSettings.seaLevel + 3);
  assert.ok(new THREE.Vector3(...plan.position).length()
    > new THREE.Vector3(...sample.position).length());
}

for (const useNetworkSpawn of [false, true]) {
  const existingPlayers: Record<string, NetworkTransform> = useNetworkSpawn
    ? { peer: {
      position: { x: 0, y: planetSettings.radius, z: 0 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    } }
    : {};
  for (let attempt = 0; attempt < 12; attempt++) {
    assertSnowPlan(planSnowRespawn(existingPlayers, useNetworkSpawn));
  }
}

let underwaterDirection: THREE.Vector3 | null = null;
for (let index = 0; index < 512 && !underwaterDirection; index++) {
  const y = 1 - 2 * (index + 0.5) / 512;
  const radial = Math.sqrt(1 - y * y);
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  const direction = new THREE.Vector3(radial * Math.cos(angle), y, radial * Math.sin(angle));
  if (surface.sample(direction.x, direction.y, direction.z, rayStartRadius)?.biomeId === BiomeId.Underwater) {
    underwaterDirection = direction;
  }
}
assert.ok(underwaterDirection);
const underwater = underwaterDirection as THREE.Vector3;
const randomValues = [
  (Math.atan2(underwater.z, underwater.x) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI),
  (underwater.y + 1) / 2,
];
const originalRandom = Math.random;
let randomIndex = 0;
try {
  Math.random = () => randomValues[randomIndex++ % randomValues.length];
  assertSnowPlan(planSnowRespawn({}, false));
} finally {
  Math.random = originalRandom;
}

console.log('PASS: respawns land in SNOW above the waterline');

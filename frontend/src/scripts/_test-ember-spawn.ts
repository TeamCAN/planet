import assert from 'node:assert/strict';
import alea from 'alea';
import { Vector3 } from 'three';
import { planetSettings } from '@/features/planet/constants';
import { getEmberTerrainChunks, sampleEmberElevation } from '@/features/planet/ember/emberTerrain';
import { getSharedTerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import { playerSettings } from '@/features/player/constants';
import {
  planEmberSpawn, PLAYER_SPAWN_SURFACE_OFFSET, PLAYER_LANDING_CLEARANCE,
} from '@/features/spawn/playerSpawn';
import type { NetworkTransform } from '@/features/network/types';

const peers: Record<string, NetworkTransform> = {
  peer: { position: { x: 0, y: 500, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
};
const originalRandom = Math.random;
// Terrain construction also uses randomness; prepare it before fixing spawn seeds.
getSharedTerrainSurfaceIndex(getEmberTerrainChunks());
function planWithSeed(seed: string, network: boolean, players = peers) {
  Math.random = alea(seed);
  return planEmberSpawn(players, network);
}
function assertLand(plan: ReturnType<typeof planEmberSpawn>) {
  const direction = new Vector3(...plan.direction);
  assert.ok(Math.abs(direction.length() - 1) < 1e-10);
  const sample = getSharedTerrainSurfaceIndex(getEmberTerrainChunks()).sample(
    ...plan.direction, planetSettings.radius + 150,
  );
  assert.ok(sample);
  const elevation = Math.hypot(...sample.position) - planetSettings.radius;
  assert.ok(elevation > planetSettings.seaLevel + 6);
  const normalUp = new Vector3(...sample.normal).dot(direction);
  assert.ok(normalUp >= Math.cos(playerSettings.controller.maxSlopeClimbAngle));
  const expected = new Vector3(...sample.position).addScaledVector(direction,
    (PLAYER_SPAWN_SURFACE_OFFSET + PLAYER_LANDING_CLEARANCE) / normalUp);
  assert.ok(expected.distanceTo(new Vector3(...plan.position)) < 1e-8);
}
try {
  const positions = new Set<string>();
  for (let index = 0; index < 64; index++) {
    const seed = `ember-spawn-${index}`;
    const solo = planWithSeed(seed, false, {});
    const network = planWithSeed(seed, true);
    assert.deepEqual(network, solo, 'Ember must sample globally regardless of network peers');
    assert.deepEqual(planWithSeed(seed, true, {}), solo);
    assertLand(network);
    positions.add(network.position.join(','));
  }
  assert.ok(positions.size > 32, 'Different random samples must produce varied spawn positions');

  // Force every random candidate into water to exercise the bounded fallback.
  let water: [number, number] | undefined;
  for (let index = 0; index < 512 && !water; index++) {
    const y = 1 - 2 * (index + 0.5) / 512;
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    const radial = Math.sqrt(1 - y * y);
    if (sampleEmberElevation(radial * Math.cos(angle), y, radial * Math.sin(angle))
      <= planetSettings.seaLevel + 6) {
      water = [(angle / (2 * Math.PI)) % 1, (y + 1) / 2];
    }
  }
  assert.ok(water);
  let calls = 0;
  Math.random = () => water[calls++ % 2];
  assertLand(planEmberSpawn({}, false));
  assert.equal(calls, 256, 'Random attempts must remain bounded before fallback');
  console.log('PASS: global Ember spawn, peer independence, land clearance, varied positions, water fallback');
} finally {
  Math.random = originalRandom;
}

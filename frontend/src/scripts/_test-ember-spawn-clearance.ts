import assert from 'node:assert/strict';
import alea from 'alea';
import RAPIER from '@dimforge/rapier3d-compat';
import { getEmberTerrainChunks } from '@/features/planet/ember/emberTerrain';
import { planEmberSpawn } from '@/features/spawn/playerSpawn';
import { playerSettings } from '@/features/player/constants';

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
const originalRandom = Math.random;
try {
  for (const chunk of getEmberTerrainChunks()) {
    const vertices = chunk.getAttribute('position').array as Float32Array;
    const indices = chunk.getIndex()?.array as Uint32Array | undefined
      ?? Uint32Array.from({ length: vertices.length / 3 }, (_, index) => index);
    world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices));
  }
  world.step();
  // A bounding sphere covers the standing capsule in every orientation,
  // including its initial world-Y orientation before gravity aligns it.
  const extent = playerSettings.standingCollider.halfHeight + playerSettings.standingCollider.radius;
  const shape = new RAPIER.Ball(extent);
  for (let index = 0; index < 1024; index++) {
    Math.random = alea(`ember-clearance-${index}`);
    const plan = planEmberSpawn({}, false);
    const [x, y, z] = plan.position;
    const overlap = world.intersectionWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, shape);
    assert.equal(overlap, null, `Spawn ${index} must clear the actual terrain collider`);
  }
  console.log('PASS: 1024 Ember spawns clear actual Rapier terrain in every capsule orientation');
} finally {
  Math.random = originalRandom;
  world.free();
}

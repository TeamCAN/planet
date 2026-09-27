import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { BIOME_WEIGHTS_ATTRIBUTE } from '../features/biome';
import { buildIcePlateGeometry } from '../features/planet/ice/icePlateGeometry';

const corners = [
  new Vector3(-5, 493, -5), new Vector3(-5, 493, 5),
  new Vector3(5, 493, 5), new Vector3(5, 493, -5),
];
const source = new BufferGeometry();
const vertices = [corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]];
source.setAttribute('position', new BufferAttribute(new Float32Array(vertices.flatMap((v) => [v.x, v.y, v.z])), 3));
source.setAttribute(BIOME_WEIGHTS_ATTRIBUTE, new BufferAttribute(new Float32Array(vertices.flatMap(() => [0, 0, 1, 0])), 4));
const ice = buildIcePlateGeometry(source);
assert.ok(ice);
const positions = ice.getAttribute('position').array as Float32Array;
let bottomCount = 0;
let topCount = 0;
for (let i = 0; i < positions.length; i += 3) {
  if (positions[i + 1] < 493) bottomCount++;
  if (positions[i + 1] > 493.15) topCount++;
}
assert.ok(bottomCount > 0, 'ICE outer edges need side wall vertices below terrain');
assert.ok(topCount > 0, 'ICE surface needs raised top vertices');

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
const indices = new Uint32Array(positions.length / 3);
for (let i = 0; i < indices.length; i++) indices[i] = i;
world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices));
world.step();
const hits = [-3, -1, 1, 3].flatMap((x) => [-3, -1, 1, 3].map((z) => {
  const hit = world.castRay(new RAPIER.Ray({ x, y: 500, z }, { x: 0, y: -1, z: 0 }), 20, true);
  return hit ? 500 - hit.timeOfImpact : null;
}));
assert.ok(hits.some((height) => height !== null), 'ICE top surface needs a Rapier ray hit');
assert.ok(hits.every((height) => height === null || (height > 493.02 && height < 493.5)), `Unexpected ICE collision heights ${hits}`);
const sideHit = world.castRay(new RAPIER.Ray({ x: 7, y: 493.1, z: 0 }, { x: -1, y: 0, z: 0 }), 5, true);
assert.ok(sideHit, 'ICE outer side needs a Rapier ray hit');
console.log('ICE plate surface and outer side collision: passed');

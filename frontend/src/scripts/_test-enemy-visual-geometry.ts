import assert from 'node:assert/strict';
import { getEnemyBodyGeometry, getEnemyFaceGeometry } from '../features/enemy/enemyVisualGeometry';
const body = getEnemyBodyGeometry(), face = getEnemyFaceGeometry();
assert.equal(body, getEnemyBodyGeometry(), 'spawns reuse one body geometry');
assert.equal(face, getEnemyFaceGeometry(), 'spawns reuse one classic face geometry');
body.computeBoundingBox(); face.computeBoundingBox();
for (const dimension of ['x', 'y', 'z'] as const) {
  assert(Math.abs(body.boundingBox!.min[dimension] + .7) < 1e-5);
  assert(Math.abs(body.boundingBox!.max[dimension] - .7) < 1e-5);
}
assert.equal(face.getAttribute('position').count, 96, 'all four eye boxes retained');
assert.equal(face.getIndex()!.count, 144);
assert.equal(face.groups.length, 0, 'single material submits the whole face once');
const colors = face.getAttribute('color'), emission = face.getAttribute('enemyEyeEmission');
for (let index = 0; index < colors.count; index++) {
  const highlight = Math.floor(index / 24) % 2 === 1;
  assert(highlight ? emission.getX(index) > 0 : emission.getX(index) === 0, 'only highlights emit light');
}
assert(Array.from(body.getAttribute('normal').array).every(Number.isFinite), 'all shared-body normals are finite');
console.log('Shared enemy body bounds, classic face boxes/colors/emission and single draw geometry passed');

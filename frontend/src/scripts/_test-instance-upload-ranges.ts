import assert from 'node:assert/strict';
import { BoxGeometry, Group, InstancedMesh, Matrix4 } from 'three';
import { applyVisibleInstances, createInstancedCullingTarget } from '../core/systems/updateCullingSystem';

const geometry = new BoxGeometry();
const mesh = new InstancedMesh(geometry, undefined, 2048);
const matrices = Array.from({ length: 2048 }, (_, i) => new Matrix4().makeTranslation(i, 0, 0));
const target = createInstancedCullingTarget([mesh], new Group(), matrices, { occluderRadius: 0, insideBehavior: 'show', viewRole: 'main' });
const front = Array.from({ length: 256 }, (_, i) => i);
const rear = front.map(i => i + 1024);
const start = performance.now();
for (let frame = 0; frame < 10_000; frame++) {
  applyVisibleInstances(target, frame % 2 === 0 ? rear : front);
  assert.equal(mesh.instanceMatrix.updateRanges.length, 1, 'Source ranges must remain bounded when Three only clears its internal interleaved buffer');
}
assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 256 * 16 }]);
const unchangedVersion = mesh.instanceMatrix.version;
applyVisibleInstances(target, front.slice(0, 128));
assert.equal(mesh.instanceMatrix.version, unchangedVersion, 'Count-only changes must not re-upload');
mesh.instanceMatrix.clearUpdateRanges();
applyVisibleInstances(target, front.map((value, i) => i === 100 ? 1500 : value).slice(0, 128));
assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 100 * 16, count: 16 }]);
applyVisibleInstances(target, front.map((value, i) => i === 3 ? 1600 : value).slice(0, 128));
assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 3 * 16, count: 98 * 16 }], 'Pending offscreen changes must survive later updates');
const matrix = new Matrix4(); mesh.getMatrixAt(3, matrix); assert(matrix.equals(matrices[1600]));
mesh.getMatrixAt(100, matrix); assert(matrix.equals(matrices[100]));
console.log(`10,000 alternating main/rear updates retain one pending upload range (${(performance.now() - start).toFixed(1)}ms); sparse and offscreen updates preserved`);
geometry.dispose(); mesh.dispose();

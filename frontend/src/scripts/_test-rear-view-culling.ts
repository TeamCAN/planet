import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, PerspectiveCamera } from 'three';
import { Cullable } from '../core/traits/Cullable';
import { createGeometryCullingTarget, createInstancedCullingTarget, updateCullingSystem } from '../core/systems/updateCullingSystem';
import { withRearViewCulling } from '../features/camera/rearView/withRearViewCulling';

const world = createWorld(), root = new Group(), geometry = new BoxGeometry();
const front = new Mesh(geometry), rear = new Mesh(geometry);
front.position.z = -4; rear.position.z = 4; root.add(front, rear);
const options = { occluderRadius: 0, insideBehavior: 'show' as const, frustumCulling: true };
for (const mesh of [front, rear]) world.spawn(Cullable(createGeometryCullingTarget(mesh, root, geometry, options)));
const instances = new InstancedMesh(geometry, undefined, 2); root.add(instances);
const matrices = [-4, 4].map(z => new Matrix4().makeTranslation(0, 0, z));
const target = createInstancedCullingTarget([instances], root, matrices, { ...options, viewRole: 'main' });
world.spawn(Cullable(target));
const main = new PerspectiveCamera(75, 1, .1, 20);
const back = new PerspectiveCamera(75, 1, .1, 20); back.rotation.y = Math.PI;
updateCullingSystem(world, main, root);
assert.equal(front.visible, true); assert.equal(rear.visible, false);
assert.deepEqual(target.visibleIndices, [0]);
const savedPosition = target.lastCameraPosition.clone(), savedProjection = target.lastProjectionView.clone();
for (const fails of [false, true]) {
  const render = () => withRearViewCulling(world, back, () => {
    assert.equal(front.visible, false); assert.equal(rear.visible, true, 'behind-main terrain must appear in rear view');
    assert.deepEqual(target.visibleIndices, [1], 'rear-only instances must be uploaded');
    if (fails) throw new Error('render failed');
  });
  if (fails) assert.throws(render, /render failed/); else render();
  assert.equal(front.visible, true); assert.equal(rear.visible, false);
  assert.deepEqual(target.visibleIndices, [0]);
  assert.ok(target.lastCameraPosition.equals(savedPosition));
  assert.ok(target.lastProjectionView.equals(savedProjection));
  const matrix = new Matrix4(); instances.getMatrixAt(0, matrix);
  assert.ok(matrix.equals(matrices[0]), 'main instance matrix must be restored');
}
world.destroy(); geometry.dispose(); instances.dispose();
console.log('Rear camera object/instance visibility and main-view restoration on success/failure passed');

import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Frustum, Sphere, Vector3, WebGPUCoordinateSystem } from 'three';
import { Cullable } from '../core/traits/Cullable';
import { createGeometryCullingTarget, createInstancedCullingTarget, updateCullingSystem } from '../core/systems/updateCullingSystem';

const world = createWorld();
const root = new Group();
const geometry = new BoxGeometry(1, 1, 1);
const mesh = new Mesh(geometry, new MeshBasicMaterial());
mesh.position.set(0, 0, 2);
root.add(mesh);
const target = createGeometryCullingTarget(mesh, root, geometry, {
  occluderRadius: 1,
  insideBehavior: 'show',
  frustumCulling: true,
});
world.spawn(Cullable(target));
const baseTerrain = new Mesh(geometry, new MeshBasicMaterial());
baseTerrain.position.set(0, 0, 20);
root.add(baseTerrain);
world.spawn(Cullable(createGeometryCullingTarget(baseTerrain, root, geometry, {
  occluderRadius: 1,
  insideBehavior: 'show',
  frustumCulling: true,
})));
const sideTerrain = new Mesh(geometry, new MeshBasicMaterial());
sideTerrain.position.set(7, 0, 2);
root.add(sideTerrain);
world.spawn(Cullable(createGeometryCullingTarget(sideTerrain, root, geometry, {
  occluderRadius: 1,
  insideBehavior: 'show',
  frustumCulling: true,
})));
const matrices = [2, 20].map((z) => new Matrix4().makeTranslation(0, 0, z));
const vegetation = new InstancedMesh(geometry, new MeshBasicMaterial(), matrices.length);
root.add(vegetation);
world.spawn(Cullable(createInstancedCullingTarget([vegetation], root, matrices, {
  occluderRadius: 1,
  insideBehavior: 'show',
})));
const shadowCaster = new InstancedMesh(geometry, new MeshBasicMaterial(), matrices.length);
shadowCaster.castShadow = true;
root.add(shadowCaster);
world.spawn(Cullable(createInstancedCullingTarget([shadowCaster], root, matrices, {
  occluderRadius: 1,
  insideBehavior: 'show',
})));

const mainCamera = new PerspectiveCamera(60, 1, 0.1, 100);
mainCamera.position.set(0, 0, 10);
mainCamera.lookAt(0, 0, 0);
const debugCamera = new PerspectiveCamera(60, 1, 0.1, 100);
debugCamera.position.set(10, 0, 10);
debugCamera.lookAt(10, 0, 0);

updateCullingSystem(world, mainCamera, root, true, undefined, true);
assert.equal(mesh.visible, true);
assert.equal(mesh.frustumCulled, false);
assert.equal(baseTerrain.visible, false);
assert.equal(sideTerrain.visible, false);
assert.equal(vegetation.count, 1);
assert.equal(shadowCaster.count, 2);
assert.equal(vegetation.frustumCulled, false);
debugCamera.position.set(-10, 10, 10);
debugCamera.updateMatrixWorld();
updateCullingSystem(world, mainCamera, root, true, undefined, true);
assert.equal(mesh.visible, true);
assert.equal(baseTerrain.visible, false);
assert.equal(vegetation.count, 1);

mainCamera.fov = 90;
mainCamera.updateProjectionMatrix();
updateCullingSystem(world, mainCamera, root, true, undefined, true);
assert.equal(sideTerrain.visible, true);
mainCamera.fov = 60;
mainCamera.updateProjectionMatrix();

updateCullingSystem(world, mainCamera, root);
assert.equal(vegetation.count, 1);
assert.equal(shadowCaster.count, 2);
assert.equal(shadowCaster.frustumCulled, true);

mainCamera.coordinateSystem = WebGPUCoordinateSystem;
mainCamera.updateProjectionMatrix();
updateCullingSystem(world, mainCamera, root, true, undefined, true);
assert.equal(mesh.visible, true);
assert.equal(baseTerrain.visible, false);
assert.equal(vegetation.count, 1);

mainCamera.fov = 15;
mainCamera.updateProjectionMatrix();
updateCullingSystem(world, mainCamera, root, true, undefined, true);
assert.equal(vegetation.count, 1);
mainCamera.fov = 60;
mainCamera.updateProjectionMatrix();

mainCamera.lookAt(10, 0, 0);
updateCullingSystem(world, mainCamera, root, true, undefined, true);
assert.equal(mesh.visible, false);

updateCullingSystem(world, debugCamera, root);
assert.equal(mesh.frustumCulled, true);
assert.equal(mesh.visible, false);
assert.equal(vegetation.count, 0);
assert.equal(shadowCaster.count, 2);

updateCullingSystem(world, debugCamera, root, false);
assert.equal(mesh.frustumCulled, true);
assert.equal(mesh.visible, true);
assert.equal(vegetation.count, 2);

console.log('planet frustum culling passed');

const batchWorld = createWorld(), batchRoot = new Group();
const batchMatrices = Array.from({ length: 4096 }, (_, i) => new Matrix4().makeTranslation((i % 16 - 8) * 7.1, (Math.floor(i / 16) % 16 - 8) * 7.3, (Math.floor(i / 256) - 8) * 7.7));
const batch = new InstancedMesh(geometry, new MeshBasicMaterial(), batchMatrices.length);
batchRoot.add(batch);
const indexed = createInstancedCullingTarget([batch], batchRoot, batchMatrices, { occluderRadius: 1, insideBehavior: 'show', viewRole: 'main' });
batchWorld.spawn(Cullable(indexed));
const batchCamera = new PerspectiveCamera(60, 1.3, 0.1, 200);
for (let turn = 0; turn < 100; turn++) {
  batchRoot.rotation.set(turn * 0.03, turn * 0.07, turn * 0.02);
  batchRoot.updateMatrixWorld(true);
  batchCamera.lookAt(new Vector3(Math.sin(turn * 0.04), 0.1, -Math.cos(turn * 0.04))); batchCamera.updateMatrixWorld();
  updateCullingSystem(batchWorld, batchCamera, batchRoot);
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(batchCamera.projectionMatrix, batchCamera.matrixWorldInverse));
  const expected = indexed.instances.flatMap((instance, i) => frustum.intersectsSphere(new Sphere().copy(instance.localBoundingSphere).applyMatrix4(batchRoot.matrixWorld)) ? [i] : []);
  assert.deepEqual(indexed.visibleIndices, expected);
}
batchWorld.destroy(); batch.material.dispose();
console.log('4096-instance hierarchy matches brute force through 100 camera/root rotations.');

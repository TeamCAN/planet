import assert from 'node:assert/strict';
import { BoxGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { prepareGameplayObjects, prepareGameplayViews, registerGameplayPreparation, withOnlyPreparationMeshes } from '../features/graphic/gpuPreparation/gameplayPreparation';
import { registerSceneViewPreparation } from '../features/graphic/gpuPreparation/sceneViewPreparation';

const scene = new Scene(), camera = new PerspectiveCamera(), parent = new Group();
parent.visible = false; parent.userData.prepareForGameplay = true; scene.add(parent);
const meshes = Array.from({ length: 9 }, () => new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
meshes.forEach(mesh => { mesh.visible = false; parent.add(mesh); });
const terrain = new Mesh(new BoxGeometry(), new MeshBasicMaterial()); scene.add(terrain);
const light = new DirectionalLight(); light.castShadow = true; light.shadow.needsUpdate = true; scene.add(light);
let calls = 0, insideView = false;
const submitted = new Set<Mesh>();
let release: (() => void) | undefined;
let fence = new Promise<void>(resolve => { release = resolve; });
const unregister = registerSceneViewPreparation(scene, async () => {}, () => {
  calls++;
  assert.ok(insideView, 'each batch must use the landing camera/background scope');
  assert.ok(parent.visible && !terrain.visible && light.visible && light.castShadow);
  assert.equal(light.shadow.autoUpdate, false);
  const batch = meshes.filter(mesh => mesh.visible);
  assert.ok(batch.length > 0 && batch.length <= 4);
  batch.forEach(mesh => { assert.equal(mesh.frustumCulled, false); submitted.add(mesh); });
  return fence;
});
const withView = <T>(operation: () => T) => {
  insideView = true;
  try { return operation(); } finally { insideView = false; }
};
const assertRestored = () => {
  assert.equal(parent.visible, false); assert.equal(terrain.visible, true);
  assert.ok(meshes.every(mesh => !mesh.visible && mesh.frustumCulled));
  assert.equal(light.shadow.autoUpdate, true); assert.equal(light.shadow.needsUpdate, true);
};
const pending = prepareGameplayObjects(scene, camera, withView, () => false);
assertRestored(); // Includes the time spent awaiting a GPU promise.
release!(); await pending;
assert.equal(submitted.size, 9); assert.equal(calls, 3); assertRestored();
await prepareGameplayObjects(scene, camera, withView, () => false);
assert.equal(calls, 3, 'unchanged resources must not extend repeated loading');
fence = Promise.resolve();
(meshes[0].material as MeshBasicMaterial).needsUpdate = true;
await prepareGameplayObjects(scene, camera, withView, () => false);
assert.equal(calls, 4, 'changed shader must be prepared again');
await prepareGameplayObjects(scene, new PerspectiveCamera(), withView, () => true);
assert.equal(calls, 4, 'cancelled landing must not submit work');
await prepareGameplayObjects(scene, new PerspectiveCamera(), withView, () => false);
assert.equal(calls, 7, 'a different camera needs its own preparation');
assert.throws(() => withOnlyPreparationMeshes(scene, [meshes[0]], () => { throw new Error('failed'); }), /failed/);
assertRestored();
let viewCalls = 0;
const removeView = registerGameplayPreparation(scene, async (view, scoped) => {
  assert.equal(view, camera); scoped(() => { assert.ok(insideView); viewCalls++; });
});
await prepareGameplayViews(scene, camera, withView, () => false);
removeView(); await prepareGameplayViews(scene, camera, withView, () => false);
assert.equal(viewCalls, 1, 'unmounted views must not run');
unregister();
for (const mesh of [...meshes, terrain]) { mesh.geometry.dispose(); (mesh.material as MeshBasicMaterial).dispose(); }
console.log('Gameplay preparation: hidden ancestors, four-mesh batches, scoped views, caching, cancellation and failure restoration passed.');

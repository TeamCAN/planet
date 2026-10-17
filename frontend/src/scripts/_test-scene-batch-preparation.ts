import assert from 'node:assert/strict';
import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { prepareSceneInBatches } from '../features/graphic/gpuPreparation/sceneBatchPreparation';

globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 0)) as unknown as typeof requestAnimationFrame;
const scene = new Scene();
const meshes = Array.from({ length: 25 }, () => new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
scene.add(...meshes);
meshes[24].visible = false;
const initial = meshes.map((mesh) => mesh.visible);
let batches = 0;
let renders = 0;
await prepareSceneInBatches(scene, new PerspectiveCamera(), async () => {
  assert.ok(meshes.filter((mesh) => mesh.visible).length <= 16);
  // 비동기 컴파일 대기 중 culling 프레임이 가시성을 갱신하는 상황 재현
  meshes.forEach((mesh) => { mesh.visible = true; });
  batches++;
}, () => {
  assert.ok(meshes.filter((mesh) => mesh.visible).length <= 16);
  assert.equal(meshes[24].visible, false);
  renders++;
});
assert.ok(batches > 1 && batches < 6);
assert.ok(renders > 1 && renders < 6);
assert.deepEqual(meshes.map((mesh) => mesh.visible), initial);
let releaseFirstCompile: (() => void) | undefined;
const firstCompilePending = new Promise<void>((resolve) => { releaseFirstCompile = resolve; });
let activeCompiles = 0;
let maximumActiveCompiles = 0;
const sequentialPreparation = prepareSceneInBatches(scene, new PerspectiveCamera(), async () => {
  activeCompiles += 1;
  maximumActiveCompiles = Math.max(maximumActiveCompiles, activeCompiles);
  if (maximumActiveCompiles === 1 && activeCompiles === 1) await firstCompilePending;
  activeCompiles -= 1;
});
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(maximumActiveCompiles, 1, 'The next batch must wait for the active renderer compilation');
releaseFirstCompile?.();
await sequentialPreparation;
assert.equal(maximumActiveCompiles, 1, 'Renderer compilations must not overlap');
const sharedScene = new Scene();
const sharedMaterial = new MeshBasicMaterial();
const sharedMeshes = Array.from({ length: 12 }, () => new Mesh(new BoxGeometry(), sharedMaterial));
sharedScene.add(...sharedMeshes);
const submitted = new Set<Mesh>();
await prepareSceneInBatches(sharedScene, new PerspectiveCamera(), async () => {
  sharedMeshes.filter((mesh) => mesh.visible).forEach((mesh) => submitted.add(mesh));
});
assert.equal(submitted.size, 12, 'Shared materials must still prepare each object binding and geometry buffer');
sharedMeshes.forEach((mesh) => mesh.geometry.dispose());
sharedMaterial.dispose();
let submissions = 0;
const fenceMeshes = new Set<Mesh>();
await prepareSceneInBatches(scene, new PerspectiveCamera(), () => {
  submissions++;
  meshes.filter((mesh) => mesh.visible).forEach((mesh) => fenceMeshes.add(mesh));
  return Promise.resolve();
});
assert.ok(submissions > 1, 'GPU compilation must cover multiple batches');
assert.equal(fenceMeshes.size, 24);
let renderOnlyBatches = 0;
await prepareSceneInBatches(scene, new PerspectiveCamera(), null, () => {
  assert.ok(meshes.filter((mesh) => mesh.visible).length <= 16);
  renderOnlyBatches++;
});
assert.ok(renderOnlyBatches > 1);
await assert.rejects(prepareSceneInBatches(scene, new PerspectiveCamera(), async () => { throw new Error('compile failed'); }), (error: unknown) => {
  assert.match((error as Error).message, /GPU preparation batch 0-4/);
  assert.equal(((error as Error).cause as Error).message, 'compile failed');
  return true;
});
assert.deepEqual(meshes.map((mesh) => mesh.visible), initial);
let cancelled = false;
await prepareSceneInBatches(scene, new PerspectiveCamera(), async () => { cancelled = true; }, () => assert.fail('Cancelled compilation must not render'), () => cancelled);
assert.deepEqual(meshes.map((mesh) => mesh.visible), initial);
meshes.forEach((mesh) => { mesh.geometry.dispose(); (mesh.material as MeshBasicMaterial).dispose(); });
console.log('PASS: bounded scene batches, culling interference, visibility restoration, failure and cancellation');

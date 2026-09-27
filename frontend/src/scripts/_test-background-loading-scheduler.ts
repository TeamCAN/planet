import assert from 'node:assert/strict';
import * as THREE from 'three';

class HiddenDocument extends EventTarget {
  readonly hidden = true;
}

let animationFrameRequests = 0;
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: new HiddenDocument(),
});
Object.defineProperty(globalThis, 'requestAnimationFrame', {
  configurable: true,
  value: () => {
    animationFrameRequests += 1;
    return animationFrameRequests;
  },
});
Object.defineProperty(globalThis, 'cancelAnimationFrame', {
  configurable: true,
  value: () => undefined,
});

const { areLoadingTasksPaced, paceLoadingTasks, pauseLoadingTasks, scheduleLoadingRetry, scheduleLoadingTask, yieldToLoadingTask } = await import(
  '@/global/utils/loadingScheduler'
);
const { prepareSceneInBatches } = await import(
  '@/features/graphic/gpuPreparation/sceneBatchPreparation'
);

async function withTimeout<T>(operation: Promise<T>, label: string): Promise<T> {
  return Promise.race([
    operation,
    new Promise<never>((_, reject) => setTimeout(
      () => reject(new Error(`${label} timed out in a hidden document`)),
      1000,
    )),
  ]);
}

await withTimeout(yieldToLoadingTask(), 'loading task yield');
assert.equal(animationFrameRequests, 0, 'hidden loading tasks must not depend on animation frames');

const resumeLoading = pauseLoadingTasks();
let ranDuringTransition = false;
const deferredTask = scheduleLoadingTask(() => { ranDuringTransition = true; });
await new Promise((resolve) => setTimeout(resolve, 20));
assert.equal(ranDuringTransition, false, 'loading tasks must wait for the transition');
deferredTask();
resumeLoading();
await new Promise((resolve) => setTimeout(resolve, 20));
assert.equal(ranDuringTransition, false, 'cancelled loading tasks must stay cancelled');

const resumeAgain = pauseLoadingTasks();
let resolveDeferred!: () => void;
const completedAfterTransition = new Promise<void>((resolve) => { resolveDeferred = resolve; });
scheduleLoadingTask(resolveDeferred);
resumeAgain();
await withTimeout(completedAfterTransition, 'deferred loading task');

let retryCount = 0;
await withTimeout(new Promise<void>((resolve) => {
  scheduleLoadingRetry(() => {
    retryCount += 1;
    if (retryCount < 3) return false;
    resolve();
    return true;
  }, 1);
}), 'loading retry');
assert.equal(retryCount, 3, 'hidden loading retries must continue until ready');

const scene = new THREE.Scene();
scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
const camera = new THREE.PerspectiveCamera();
let compileCount = 0;
let renderCount = 0;
await withTimeout(prepareSceneInBatches(
  scene,
  camera,
  async () => { compileCount += 1; },
  async () => { renderCount += 1; },
), 'scene batch preparation');
assert.ok(compileCount > 0, 'hidden scene preparation must submit compile work');
assert.ok(renderCount > 0, 'hidden scene preparation must submit render work');
assert.equal(animationFrameRequests, 0, 'scene batches must not fall back to animation frames');

const pacedScene = new THREE.Scene();
for (let index = 0; index < 3; index += 1) {
  pacedScene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
}
const releasePacing = paceLoadingTasks();
const visiblePerBatch: number[] = [];
await withTimeout(prepareSceneInBatches(pacedScene, camera, async () => {
  visiblePerBatch.push(pacedScene.children.filter((object) => object.visible).length);
}), 'paced scene preparation');
releasePacing();
assert.equal(areLoadingTasksPaced(), false, 'loading pace must be released');
assert.deepEqual(visiblePerBatch, [3], 'small interactive preparations should finish in one bounded batch');

const releaseFencePacing = paceLoadingTasks();
let submitted = 0;
let finishFirst!: () => void;
const firstFence = new Promise<void>((resolve) => { finishFirst = resolve; });
const pendingBatches = prepareSceneInBatches(pacedScene, camera, null, () => {
  submitted += 1;
  return submitted === 1 ? firstFence : Promise.resolve();
});
await new Promise((resolve) => setTimeout(resolve, 25));
assert.equal(submitted, 1, 'GPU completion must precede the next submission');
assert.ok(pacedScene.children.every((object) => object.visible), 'normal rendering must see restored visibility while waiting');
finishFirst();
await withTimeout(pendingBatches, 'GPU fence backpressure');
releaseFencePacing();
assert.equal(submitted, 1);

console.log('PASS: hidden-tab scheduling, retries and scene batches progress without animation frames');

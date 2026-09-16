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

const { scheduleLoadingRetry, yieldToLoadingTask } = await import(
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

console.log('PASS: hidden-tab scheduling, retries and scene batches progress without animation frames');

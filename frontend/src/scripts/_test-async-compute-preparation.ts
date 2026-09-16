import assert from 'node:assert/strict';
import type { WebGPURenderer } from 'three/webgpu';
import { enableAsyncComputePreparation } from '../features/graphic/renderer/asyncComputePreparation';

globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 0)) as unknown as typeof requestAnimationFrame;
const program = {};
const pipeline = { computeProgram: program };
const binding = {};
const data = new Map<object, Record<string, unknown>>([
  [program, { module: { module: 'shader' } }], [binding, { layout: { layoutGPU: 'binding-layout' } }], [pipeline, {}],
]);
let release!: () => void;
let reject!: (error: Error) => void;
let compiling!: () => void;
let compiled = 0;
let dispatched = 0;
let syncCreated = 0;
const backend = {
  device: {
    createPipelineLayout: (descriptor: unknown) => descriptor,
    createComputePipelineAsync: (descriptor: unknown) => {
      assert.deepEqual(descriptor, { compute: { module: 'shader' }, layout: { bindGroupLayouts: ['binding-layout'] } });
      compiled++;
      compiling();
      return new Promise((resolve, fail) => { release = () => resolve('compiled-pipeline'); reject = fail; });
    },
  },
  get: (object: object) => data.get(object)!,
  createComputePipeline: (requestedPipeline: object, requestedBindings: object[]) => {
    assert.equal(requestedPipeline, pipeline);
    assert.deepEqual(requestedBindings, [binding]);
    syncCreated++;
  },
  compute: () => { assert.equal(data.get(pipeline)?.pipeline, 'compiled-pipeline'); dispatched++; },
};
const originalCreate = backend.createComputePipeline;
const originalDispatch = backend.compute;
let builtVersion = -1;
const renderer = {
  backend,
  compute: (node: { version: number }) => {
    if (builtVersion !== node.version) { backend.createComputePipeline(pipeline, [binding]); builtVersion = node.version; }
    backend.compute();
  },
  computeAsync: async () => undefined,
} as unknown as WebGPURenderer;
enableAsyncComputePreparation(renderer);
let disposeNode!: () => void;
const node = { version: 0, addEventListener: (_type: string, listener: () => void) => { disposeNode = listener; } };
let started = new Promise<void>((resolve) => { compiling = resolve; });
const first = renderer.computeAsync(node as never);
await started;
assert.equal(syncCreated, 0);
assert.equal(dispatched, 0);
assert.equal(backend.createComputePipeline, originalCreate);
assert.equal(backend.compute, originalDispatch);
release();
await first;
assert.equal(dispatched, 1);
await renderer.computeAsync(node as never);
assert.equal(compiled, 1);
assert.equal(dispatched, 2);
node.version++;
started = new Promise<void>((resolve) => { compiling = resolve; });
const cancelled = renderer.computeAsync(node as never);
await started;
disposeNode();
release();
await cancelled;
assert.equal(dispatched, 2, 'Disposed compute nodes must not dispatch after compilation');
const failedNode = { version: 2 };
started = new Promise<void>((resolve) => { compiling = resolve; });
const failed = renderer.computeAsync(failedNode as never);
await started;
reject(new Error('Async pipeline failed'));
await assert.rejects(failed, /Async pipeline failed/);
assert.equal(backend.compute, originalDispatch);
assert.equal(backend.createComputePipeline, originalCreate);
const webgl = { backend: {}, computeAsync: async () => undefined } as unknown as WebGPURenderer;
const webglCompute = webgl.computeAsync;
enableAsyncComputePreparation(webgl);
assert.equal(webgl.computeAsync, webglCompute);
console.log('PASS: asynchronous pipeline compilation, synchronous backend restoration, reuse, disposal, failure and WebGL fallback');

import assert from 'node:assert/strict';
import { readPreparedSnowLods } from '../features/planet/snow/geometry/snowLodPreparation';
import type { SnowSubchunkWorkerRequest, SnowSubchunkWorkerResponse } from '../features/planet/snow/geometry/snowSubchunk.worker';

let requests = 0;
let instances = 0;
let fail = false;
class TestWorker {
  onmessage: ((event: MessageEvent<SnowSubchunkWorkerResponse>) => void) | null = null;
  onerror = null;
  constructor() { instances++; }
  terminate() {}
  postMessage(request: SnowSubchunkWorkerRequest) {
    requests++;
    queueMicrotask(() => this.onmessage?.({ data: fail ? { ...request, error: 'Worker failure' } : {
      id: request.id, key: request.key, descriptorId: request.descriptorId,
      payload: {
        position: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
        normal: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
        aSnowable: new Float32Array([1, 1, 1]), index: new Uint16Array([0, 1, 2]),
        boundingSphere: { center: [0, 0, 0], radius: 1, baseRadius: 1 },
      },
    } } as MessageEvent<SnowSubchunkWorkerResponse>));
  }
}

async function wait(details: number[]) {
  try { readPreparedSnowLods(details, 1); }
  catch (pending: unknown) { assert.ok(pending instanceof Promise); await pending; }
  readPreparedSnowLods(details, 1);
}

async function main() {
  const original = globalThis.Worker;
  globalThis.Worker = TestWorker as unknown as typeof Worker;
  try {
    await wait([16]);
    assert.equal(requests, 20, 'Uncached subchunks must be built off-thread');
    await wait([16]);
    assert.equal(requests, 20, 'Reentry must reuse hydrated geometries');
    await wait([32, 16]);
    assert.equal(requests, 40, 'Landing only builds missing LODs');
    assert.equal(instances, 1, 'LOD stages reuse the Worker and its baked lookup');
    fail = true;
    await assert.rejects(wait([99]), /Worker failure/);
    assert.throws(() => readPreparedSnowLods([99], 1), /Worker failure/);
    console.log('PASS: asynchronous snow LOD preparation, cache reuse, shared Worker and failed-resource propagation');
  } finally { globalThis.Worker = original; }
}
void main();

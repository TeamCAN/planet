import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry } from 'three';
import { BIOME_WEIGHTS_ATTRIBUTE } from '../features/biome';
import { prepareIcePlates } from '../features/planet/ice/icePlatePreparation';

let requests = 0;
let fail = false;
let stall = false;
class TestWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror = null;
  terminate() {}
  postMessage() {
    requests++;
    if (stall) return;
    queueMicrotask(() => this.onmessage?.({ data: fail ? { error: 'Worker failure' } : {
      position: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
      color: new Float32Array(9), normal: new Float32Array(9),
    } } as MessageEvent));
  }
}
function source() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  geometry.setAttribute(BIOME_WEIGHTS_ATTRIBUTE, new BufferAttribute(new Float32Array(12), 4));
  return geometry;
}
async function main() {
  globalThis.Worker = TestWorker as unknown as typeof Worker;
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 0)) as unknown as typeof requestAnimationFrame;
  const sources = [source(), source()];
  const first = await prepareIcePlates(sources, new AbortController().signal);
  assert.equal(requests, 2);
  assert.equal(first[0]?.getAttribute('position').count, 3);
  assert.ok(first[0]?.boundingSphere);
  assert.equal(sources[0].getAttribute('position').array.byteLength, 36);
  const cached = await prepareIcePlates(sources, new AbortController().signal);
  assert.equal(requests, 2);
  assert.equal(cached[0], first[0]);
  fail = true;
  await assert.rejects(prepareIcePlates([source()], new AbortController().signal), /Worker failure/);
  stall = true;
  const controller = new AbortController();
  const cancelled = assert.rejects(prepareIcePlates([source()], controller.signal), /cancelled/);
  controller.abort();
  await cancelled;
  console.log('PASS: ice Worker hydration, original terrain buffers, cache reuse, failure and cancellation');
}
void main();

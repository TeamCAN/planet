import assert from 'node:assert/strict';
import { enqueueGpuPreparation } from '../features/graphic/gpuPreparation/preparationQueue';

const renderer = {};
const order: number[] = [];
let release!: () => void;
const gate = new Promise<void>((resolve) => { release = resolve; });
const first = enqueueGpuPreparation(renderer, async () => { order.push(1); await gate; order.push(2); });
const second = enqueueGpuPreparation(renderer, async () => { order.push(3); });
await enqueueGpuPreparation({}, async () => { order.push(0); });
assert.deepEqual(order, [1, 0], 'Independent renderers must not block each other');
release();
await Promise.all([first, second]);
assert.deepEqual(order, [1, 0, 2, 3], 'Scene mutation jobs on one renderer must be serial');
await assert.rejects(enqueueGpuPreparation(renderer, async () => { throw new Error('failed'); }), /failed/);
await enqueueGpuPreparation(renderer, async () => { order.push(4); });
await enqueueGpuPreparation(renderer, async () => { assert.fail('Cancelled work must not start'); }, () => true);
assert.equal(order.at(-1), 4, 'Failure and cancellation must not poison the queue');
console.log('PASS: renderer isolation, serial preparation, failure recovery and queued cancellation');

import assert from 'node:assert/strict';
import { takeQueuedColliderIds } from '../features/planet/snow/rendering/terrainColliderQueue';

const queue = [0, 1, 1, 2, 3, 4, 5, 6, 7, 8];
const queued = new Set(queue);
const mounted = new Set([0]);
assert.deepEqual(takeQueuedColliderIds(queue, queued, mounted, 4), [1, 2, 3, 4]);
assert.deepEqual([...queued], [5, 6, 7, 8]);
assert.deepEqual(takeQueuedColliderIds(queue, queued, mounted, 4), [5, 6, 7, 8]);
assert.equal(queued.size, 0);
assert.equal(mounted.size, 9, 'Every required tile is retained without duplicates');
queue.push(9, 10);
queued.add(9).add(10);
assert.deepEqual(takeQueuedColliderIds(queue, queued, mounted, 1), [9]);
assert.deepEqual(queue, [10], 'Runtime streaming remains bounded to one new collider');
console.log('PASS: initial collider batches, duplicate filtering, complete coverage and runtime limit');

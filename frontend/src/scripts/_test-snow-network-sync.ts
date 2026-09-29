import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { SnowChunkStore } from '../features/planet/snow/depth/SnowChunkStore';
import { SnowSyncController, SNOW_ALGORITHM_VERSION, selectSnowChunks } from '../features/network/snowSync';
import { createSnowImpactHillData, getSnowImpactHillRestoreAreas } from '../features/planet/snow/impact/SnowImpactHillStore';

const coordinate = 288.6751345948129;
const point = { x: -coordinate, y: coordinate, z: coordinate };
const highScoreHill = createSnowImpactHillData('max-score-hill', 'player', point, 300);
const hillAreas = getSnowImpactHillRestoreAreas(highScoreHill);
assert.equal(hillAreas.length, 7);
assert.equal(hillAreas.every(area => area.radius > 0 && area.radius <= 13), true);
const requests: number[][] = [];
const controller = new SnowSyncController(ids => requests.push(ids));
controller.setSelected([0]);
assert.ok(selectSnowChunks([point.x, point.y, point.z]).includes(0));
await controller.applySnapshot({
  chunkId: 0, revision: 0, algorithmVersion: SNOW_ALGORITHM_VERSION, allSnow: true,
});
controller.applyTrail({
  id: 'remote:one', from: point, to: point, radius: 2, revisions: { 0: 1 },
}, false);
let changed = 0;
let sum = 0;
for (const value of SnowChunkStore.getChunk(0)) {
  if (value !== 255) { changed++; sum += value; }
}
assert.equal(changed, 35);
assert.equal(sum, 508);

controller.applyTrail({
  id: 'remote:gap', from: point, to: point, radius: 2, revisions: { 0: 3 },
}, false);
controller.applyTrail({
  id: 'remote:gap', from: point, to: point, radius: 2, revisions: { 0: 3 },
}, false);
assert.deepEqual(requests, [[0]]);
controller.reset();
controller.setSelected([0, 4]);
SnowChunkStore.resetAll();
await controller.applySnapshot({ chunkId: 0, revision: 0, algorithmVersion: SNOW_ALGORITHM_VERSION, allSnow: true });
await controller.applySnapshot({ chunkId: 4, revision: 0, algorithmVersion: SNOW_ALGORITHM_VERSION, allSnow: true });
const edge = { x: -404.50849718747367, y: 250, z: 154.50849718747372 };
controller.applyTrail({
  id: 'remote:edge', from: edge, to: edge, radius: 2, revisions: { 0: 1, 4: 1 },
}, false);
for (const chunkId of [0, 4]) {
  let count = 0;
  let total = 0;
  for (const value of SnowChunkStore.getChunk(chunkId)) {
    if (value !== 255) { count++; total += value; }
  }
  assert.equal(count, 21);
  assert.equal(total, 264);
}
controller.applyRestore({
  id: 'hill:one', areas: [{ center: edge, radius: 2 }], revisions: { 0: 2, 4: 2 },
});
for (const chunkId of [0, 4]) {
  assert.equal(SnowChunkStore.getChunk(chunkId).every(value => value === 255), true);
}
controller.applyTrail({
  id: 'remote:after-hill', from: edge, to: edge, radius: 2, revisions: { 0: 3, 4: 3 },
}, false);
assert.equal(SnowChunkStore.getChunk(0).some(value => value !== 255), true);
controller.reset();
SnowChunkStore.resetAll();
controller.setSelected([0]);
const raw = new Uint8Array(1024 * 1024);
raw.fill(255);
raw[512 * 1024 + 512] = 0;
const encoded = gzipSync(raw).toString('base64');
const split = Math.floor(encoded.length / 2);
await controller.applySnapshot({
  chunkId: 0, revision: 4, algorithmVersion: SNOW_ALGORITHM_VERSION, encoding: 'gzip-base64',
  data: encoded.slice(0, split), partIndex: 0, partCount: 2,
});
assert.equal(SnowChunkStore.getChunk(0)[512 * 1024 + 512], 255);
await controller.applySnapshot({
  chunkId: 0, revision: 4, algorithmVersion: SNOW_ALGORITHM_VERSION, encoding: 'gzip-base64',
  data: encoded.slice(split), partIndex: 1, partCount: 2,
});
assert.equal(SnowChunkStore.getChunk(0)[512 * 1024 + 512], 0);
controller.setSelected([]);
await controller.applySnapshot({ chunkId: 0, revision: 5, algorithmVersion: SNOW_ALGORITHM_VERSION, allSnow: true });
assert.equal(SnowChunkStore.getChunk(0)[512 * 1024 + 512], 0);
controller.reset();
SnowChunkStore.resetAll();
controller.setSelected([0]);
SnowChunkStore.stampPoint(point.x, point.y, point.z, 2);
controller.trackLocal({ id: 'local:early', from: point, to: point, radius: 2 });
controller.applyTrail({ id: 'local:early', from: point, to: point, radius: 2, revisions: { 0: 1 } }, true);
const requestsBeforeStale = requests.length;
await controller.applySnapshot({ chunkId: 0, revision: 0, algorithmVersion: SNOW_ALGORITHM_VERSION, allSnow: true });
assert.equal(SnowChunkStore.getChunk(0).some(value => value !== 255), true,
  'An older snapshot must not restore snow after an acknowledged local trail');
assert.equal(requests.length, requestsBeforeStale + 1);
await controller.applySnapshot({ chunkId: 0, revision: 1, algorithmVersion: SNOW_ALGORITHM_VERSION,
  encoding: 'gzip-base64', data: gzipSync(SnowChunkStore.getChunk(0)).toString('base64') });
console.log('[SnowNetworkSync] snapshot, delta, revision-gap checks passed');

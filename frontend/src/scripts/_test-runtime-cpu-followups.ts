import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'esbuild';
import { BoxGeometry, Matrix4, PerspectiveCamera, Vector3, Sphere, BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Ray } from 'three';
import { TerrainTileIndex } from '../features/planet/snow/rendering/terrainTileIndex';
import type { PlanetColliderTile } from '../features/planet/planetColliderGeometry';
import { WaterPassVisibility } from '../features/planet/waterPassVisibility';
import { patchCoreVfxProfiling, patchRapierProfiling, patchSocketProfiling } from '../../build/runtimeProfilingPlugin';
import { submitVfxCompute } from '../global/utils/runtimeProfiling';
import RAPIER from '@dimforge/rapier3d-compat';
import { ObjectColliderStream, OBJECT_COLLIDER_SEARCH_LIMIT } from '../features/planet/objects/rendering/objectColliderStream';
import { setColliderReadiness, isColliderWorldReady } from '../global/utils/colliderReadiness';
import { selectIceEvictions } from '../features/planet/ice/icePlateEviction';
import { IcePlateRuntimeWorker } from '../features/planet/ice/icePlateRuntimeWorker';
import { BIOME_WEIGHTS_ATTRIBUTE } from '../features/biome';
import { TrajectoryPreviewCache } from '../features/weapon/utils/trajectoryPreviewCache';
import { AimTargetIndex, measureAimTarget } from '../features/weapon/aimTargetIndex';
import { setCpuFrameProfilerActive, beginCpuFrame, finishCpuFrame, readCpuProfileCapture } from '../global/utils/cpuFrameProfiler';
import { markPoseInput, markPoseStage, markPoseRenderSubmit } from '../global/utils/poseTelemetry';
import { applySphericalGravity } from '../features/gravity/applySphericalGravity';

let seed = 91234;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const direction = () => new Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize();
const tiles: PlanetColliderTile[] = Array.from({ length: 4096 }, (_, id) => ({
  id: id * 3, centerDirection: direction().toArray(), angularRadius: random() * 0.07,
  vertices: new Float32Array(), indices: new Uint32Array(),
}));
const index = new TerrainTileIndex(tiles, 500);
for (let i = 0; i < 300; i++) {
  const anchors = Array.from({ length: i % 3 + 1 }, direction);
  const distance = i % 10 === 0 ? 0 : 50 + random() * 240;
  const score = (tile: PlanetColliderTile) => Math.max(...anchors.map(a => a.dot(new Vector3(...tile.centerDirection))));
  let expected = tiles.map((t, order) => ({ t, order, score: score(t) })).filter(e => e.score >= Math.cos(distance / 500 + e.t.angularRadius));
  if (!expected.length) expected = tiles.map((t, order) => ({ t, order, score: score(t) })).sort((a, b) => b.score - a.score).slice(0, 1);
  expected.sort((a, b) => b.score - a.score || a.order - b.order);
  assert.deepEqual(index.select(anchors, distance), expected.map(e => e.t.id));
}
index.select([new Vector3(0, 1, 0)], 100);
assert.ok(index.lastCandidates < tiles.length / 4);
assert.deepEqual(new TerrainTileIndex([], 500).select([direction()], 100), []);

const camera = new PerspectiveCamera(60, 1, 0.1, 100);
const geometry = new BoxGeometry(2, 2, 2);
const visibility = new WaterPassVisibility();
assert.equal(visibility.contributes(camera, new Matrix4().makeTranslation(0, 0, -20), [geometry]), true);
assert.equal(visibility.contributes(camera, new Matrix4().makeTranslation(0, 0, 20), [geometry]), false);
assert.equal(visibility.contributes(camera, new Matrix4().makeTranslation(100, 0, -20), [geometry]), false);
assert.equal(visibility.contributes(camera, new Matrix4(), [geometry]), true);
assert.equal(visibility.contributes(camera, new Matrix4(), [geometry], 0), false);
geometry.dispose();

const rapier = readFileSync('node_modules/@react-three/rapier/dist/react-three-rapier.esm.js', 'utf8');
const patched = patchRapierProfiling(rapier);
await transform(patched, { loader: 'js' });
for (const name of ['Physics total', 'Physics step', 'Physics bridge', 'Physics events']) assert.ok(patched.includes(`beginCpuSection("${name}")`));
assert.throws(() => patchRapierProfiling(rapier.replace('const step = useCallback(dt => {', 'changed')));
const vfx = readFileSync('node_modules/core-vfx/dist/index.js', 'utf8');
await transform(patchCoreVfxProfiling(vfx), { loader: 'js' });
let invoked = 0;
const promise = Promise.resolve();
const renderer = { computeAsync(node: number) { assert.equal(this, renderer); invoked += node; return promise; } };
assert.equal(submitVfxCompute(renderer, 2), promise);
assert.equal(invoked, 2);
assert.throws(() => submitVfxCompute({ computeAsync() { throw new Error('submit'); } }, 0), /submit/);
await transform(patchSocketProfiling(readFileSync('node_modules/socket.io-client/build/esm/socket.js', 'utf8')), { loader: 'js' });

const dense = new ObjectColliderStream<number>(() => undefined);
let creations = 0;
dense.register(Array.from({ length: 3000 }, (_, i) => ({ position: [i % 5, 500, 0], radius: 1, create: () => ++creations })));
assert.equal(dense.update([0, 500, 0], () => 0), false);
assert.equal(creations, 0);
let settled = false;
for (let i = 0; i < 1000 && !settled; i++) {
  settled = dense.update([0, 500, 0], () => 0);
  assert.ok(dense.stats.scanned <= OBJECT_COLLIDER_SEARCH_LIMIT);
}
assert.ok(settled);
assert.equal(creations, 3000);
assert.equal(dense.update([0.1, 500, 0], () => 0), true, 'Dense loaded cells must not pause movement to rescan active entries');
assert.equal(dense.stats.scanned, 0);
const worldKey = {}, ownerA = {}, ownerB = {};
setColliderReadiness(worldKey, ownerA, false); setColliderReadiness(worldKey, ownerB, false);
setColliderReadiness(worldKey, ownerA, true); assert.equal(isColliderWorldReady(worldKey), false);
setColliderReadiness(worldKey, ownerB, true); assert.equal(isColliderWorldReady(worldKey), true);

const resident = Array.from({ length: 100 }, (_, i) => ({ sourceIndex: i, bounds: new Sphere(new Vector3(i * 50, 0, 0), 10) }));
const supports = [new Sphere(new Vector3(), 305), new Sphere(new Vector3(4000, 0, 0), 205)];
const evictions = selectIceEvictions(resident, supports, [50]);
assert.ok(!evictions.includes(0) && !evictions.includes(80) && !evictions.includes(50));
assert.ok(evictions.length > 60);

class WorkerMock {
  static latest: WorkerMock;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;
  constructor() { WorkerMock.latest = this; }
  postMessage() { /* 비동기 응답을 테스트에서 직접 전달 */ }
  terminate() { this.terminated = true; }
}
const previousWorker = globalThis.Worker;
globalThis.Worker = WorkerMock as unknown as typeof Worker;
const source = new BufferGeometry();
source.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
source.setAttribute(BIOME_WEIGHTS_ATTRIBUTE, new Float32BufferAttribute(Array(12).fill(0.25), 4));
const worker = new IcePlateRuntimeWorker();
try {
  const first = worker.generate(source);
  await assert.rejects(worker.generate(source), /busy/);
  WorkerMock.latest.onmessage?.({ data: { position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) } });
  const result = await first;
  assert.ok(result?.boundingSphere);
  result?.dispose();
  const cancelled = worker.generate(source);
  worker.dispose();
  await assert.rejects(cancelled, /cancelled/);
  assert.equal(WorkerMock.latest.terminated, true);
  assert.equal(WorkerMock.latest.onmessage, null);
} finally { worker.dispose(); source.dispose(); globalThis.Worker = previousWorker; }

await RAPIER.init();
const physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
try {
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 500, 0));
  physics.createCollider(RAPIER.ColliderDesc.ball(1), body);
  physics.step();
  const owner = {};
  setColliderReadiness(physics, owner, false);
  const before = body.linvel();
  assert.equal(applySphericalGravity(physics, 0.1, 9.81), 0);
  assert.deepEqual(body.linvel(), before, 'Waiting for colliders must not accumulate gravity impulses');
  setColliderReadiness(physics, owner, true);
  physics.removeRigidBody(body);
  const ground = physics.createCollider(RAPIER.ColliderDesc.cuboid(100, 1, 100).setCollisionGroups((1 << 16) | 0xffff));
  physics.step();
  const cache = new TrajectoryPreviewCache();
  const input = { position: new Vector3(0, 5, 0), velocity: new Vector3(4, 0, 0), rapierWorld: physics };
  const prediction = { points: [] as Vector3[], impactPosition: null as Vector3 | null };
  assert.equal(cache.update(input, prediction, 0), true);
  cache.update(input, prediction, 1);
  assert.equal(cache.update(input, prediction, 2), false);
  assert.equal(cache.update(input, prediction, 60), true);
  input.velocity.x = 5;
  assert.equal(cache.update(input, prediction, 61), true);
  cache.update(input, prediction, 62);
  assert.equal(cache.update(input, prediction, 63), false);
  ground.setTranslation({ x: 0, y: -0.5, z: 0 }); physics.step();
  assert.equal(cache.update(input, prediction, 64), true);
  physics.removeCollider(ground, true);
  physics.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100).setCollisionGroups((1 << 16) | 0xffff));
  physics.step();
  assert.equal(cache.update(input, prediction, 65), true);
} finally { physics.free(); }

const targetGeometry = new BoxGeometry(1, 1, 1), targetMaterial = new MeshBasicMaterial();
const targets = Array.from({ length: 100 }, (_, i) => {
  const model = new Mesh(targetGeometry, targetMaterial); model.position.set(i * 4, 0, -10);
  return { model, id: String(i), bounds: measureAimTarget(model), order: i };
});
const targetIndex = new AimTargetIndex(targets);
assert.deepEqual(targetIndex.query(new Ray(new Vector3(), new Vector3(0, 0, -1)), 20).map(target => target.id), ['0']);
assert.deepEqual(targetIndex.query(new Ray(new Vector3(), new Vector3(0, 0, -1)), 2), []);
targetGeometry.dispose(); targetMaterial.dispose();

setCpuFrameProfilerActive(true); beginCpuFrame();
markPoseInput('look'); markPoseStage('camera', 'look', [1, 2, 3]); markPoseRenderSubmit();
finishCpuFrame();
const capture = readCpuProfileCapture();
assert.ok(capture.events.some(event => event.kind === 'marker' && event.name === 'Input render submit' && event.data?.channel === 'look'));
assert.equal(capture.frames[0].sections['Input render submit'], undefined);
setCpuFrameProfilerActive(false); setCpuFrameProfilerActive(true);
markPoseRenderSubmit(); assert.equal(readCpuProfileCapture().events.length, 0);
setCpuFrameProfilerActive(false);
console.log('Runtime CPU followups: terrain candidate equivalence, water visibility and installed adapters passed');

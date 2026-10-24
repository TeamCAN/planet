import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { VFXParticleSystem } from 'core-vfx';
import { prepareVfxDormancy, updateDormantVfx } from '../features/graphic/effects/vfxDormancy';
import { patchVfxUpdate } from '../../build/vfxDormancyPlugin';
import { WaterDepthCache } from '../features/planet/waterDepthCache';
import { BufferAttribute, BoxGeometry, Matrix4, PerspectiveCamera } from 'three';
import { predictGrenadeTrajectory, type GrenadeTrajectoryPrediction } from '../features/weapon/utils/predictGrenadeTrajectory';
import type { World } from '@dimforge/rapier3d-compat';
import { getCrosshairNdc, invalidateCrosshairLayout, registerCrosshairElement } from '../features/weapon/crosshairScreenPoint';

let updates = 0;
let liveFor = 0;
const mock = {
  initialized: true, features: { trails: false, trailHistory: false },
  uniforms: { lifetimeMin: { value: 1 }, lifetimeMax: { value: 2 } },
  spawn(_x: number, _y: number, _z: number, _count?: number, overrides?: Record<string, unknown> | null) {
    const duration = overrides?.lifetime;
    liveFor = Array.isArray(duration) ? Math.max(...duration) : typeof duration === 'number' ? duration : 1;
  },
  clear() { liveFor = 0; },
  async update(delta: number) { updates++; liveFor = Math.max(0, liveFor - delta); },
};
const system = mock as unknown as VFXParticleSystem;
prepareVfxDormancy(system);
system.spawn(0, 0, 0, 1, { lifetime: [2, 4] });
for (let i = 0; i < 50; i++) await updateDormantVfx(system, 0.1);
assert.equal(liveFor, 0, 'Long overrides emitted before the first frame must finish');
const dormantUpdates = updates;
for (let i = 0; i < 100; i++) await updateDormantVfx(system, 0.1);
assert.equal(updates, dormantUpdates, 'Dead systems must stop update/compute submissions');
system.spawn(0, 0, 0, 2);
await updateDormantVfx(system, 0.1);
assert.equal(updates, dormantUpdates + 1, 'Burst must wake on the very next frame');
system.clear();
await updateDormantVfx(system, 0.1);
assert.equal(updates, dormantUpdates + 1, 'Clear must return to sleep');
mock.features.trails = true;
await updateDormantVfx(system, 0.1);
assert.equal(updates, dormantUpdates + 2, 'Trail systems retain the original update policy');
const cold = { ...mock, initialized: false, features: { trails: false, trailHistory: false } } as unknown as VFXParticleSystem;
prepareVfxDormancy(cold);
cold.initialized = true;
const beforeCold = updates;
await updateDormantVfx(cold, 0.1);
assert.equal(updates, beforeCold, 'New empty systems must not start simulation updates');
const dependency = readFileSync(new URL('../../node_modules/r3f-vfx/dist/index.js', import.meta.url), 'utf8');
const patched = patchVfxUpdate(dependency);
assert.ok(patched.includes('prepareVfxDormancy(system);'));
assert.ok(patched.includes('void updateDormantVfx(system, delta);'));
assert.throws(() => patchVfxUpdate('changed dependency'), /hook changed/);

const camera = new PerspectiveCamera();
camera.updateWorldMatrix(true, false);
const root = new Matrix4();
const geometry = new BoxGeometry();
const cache = new WaterDepthCache();
assert.equal(cache.matches(camera, root, [geometry]), false);
cache.remember(camera, root, [geometry]);
assert.equal(cache.matches(camera, root, [geometry]), true);
camera.position.x = 1;
camera.updateWorldMatrix(true, false);
assert.equal(cache.matches(camera, root, [geometry]), false);
cache.remember(camera, root, [geometry]);
camera.fov = 35;
camera.updateProjectionMatrix();
assert.equal(cache.matches(camera, root, [geometry]), false);
cache.remember(camera, root, [geometry]);
root.makeTranslation(1, 2, 3);
assert.equal(cache.matches(camera, root, [geometry]), false);
cache.remember(camera, root, [geometry]);
geometry.getAttribute('position').needsUpdate = true;
assert.equal(cache.matches(camera, root, [geometry]), false);
cache.remember(camera, root, [geometry]);
geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
assert.equal(cache.matches(camera, root, [geometry]), false);
cache.remember(camera, root, [geometry]);
geometry.setDrawRange(1, 2);
assert.equal(cache.matches(camera, root, [geometry]), false);
cache.remember(camera, root, [geometry]);
cache.invalidate();
assert.equal(cache.matches(camera, root, [geometry]), false);
geometry.dispose();

const target: GrenadeTrajectoryPrediction = { points: [], impactPosition: null };
const other: GrenadeTrajectoryPrediction = { points: [], impactPosition: null };
const rayOrigins: number[] = [];
const physics = { castRay(ray: { origin: { x: number } }) { rayOrigins.push(ray.origin.x); return null; } } as unknown as World;
const input = { position: new (await import('three')).Vector3(0, 500, 0), velocity: new (await import('three')).Vector3(20, 5, 0), rapierWorld: physics };
predictGrenadeTrajectory(input, target);
const oldPoint = target.points[0];
const coordinates = target.points.map(point => point.toArray());
predictGrenadeTrajectory(input, target);
assert.equal(target.points[0], oldPoint, 'Preview output must reuse per-owner points');
assert.deepEqual(target.points.map(point => point.toArray()), coordinates);
assert.notEqual(rayOrigins[0], rayOrigins[1], 'Reused Rapier ray must follow each trajectory step');
predictGrenadeTrajectory(input, other);
assert.notEqual(other.points[0], target.points[0], 'Two preview owners must not share output points');

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
Object.defineProperty(globalThis, 'window', { configurable: true, value: { innerWidth: 1000, innerHeight: 800 } });
try {
  let reads = 0;
  const canvas = { getBoundingClientRect: () => { reads++; return { left: 100, top: 100, width: 800, height: 600 }; } } as HTMLCanvasElement;
  registerCrosshairElement(null);
  assert.deepEqual(getCrosshairNdc(canvas)?.toArray(), [0, 0]);
  getCrosshairNdc(canvas);
  assert.equal(reads, 1);
  invalidateCrosshairLayout();
  getCrosshairNdc(canvas);
  assert.equal(reads, 2);
  getCrosshairNdc(canvas, true);
  assert.equal(reads, 3, 'Actual firing must refresh layout synchronously');
} finally {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
}
console.log('Runtime optimizations: VFX sleep/wake and version guard, water invalidation, grenade ownership/reuse, crosshair cache passed.');

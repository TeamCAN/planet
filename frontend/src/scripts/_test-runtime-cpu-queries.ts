import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { beginAimQueryBatch, endAimQueryBatch, invalidateAimQueryBatch, resolveAimRay } from '../features/weapon/screenAim';
import { PhysicsService, createSurfaceQueryContext } from '../global/utils/PhysicsService';
import { clearEnemyProjectiles, drainEnemyProjectileImpacts, getEnemyProjectiles, receiveEnemyProjectiles } from '../features/enemy/enemyProjectileFeed';
import { SnowDepthField } from '../features/planet/snow/depth/SnowDepthField';
import { SnowChunkStore } from '../features/planet/snow/depth/SnowChunkStore';
import type { SnowDepthBackend } from '../features/planet/snow/depth/snowDepthBackend';

await RAPIER.init();
const world = createWorld();
const physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
physics.createCollider(RAPIER.ColliderDesc.cuboid(10, 1, 10));
physics.step();
const origin = new Vector3(0, 5, 0);
const direction = new Vector3(0, -1, 0);
const originalCast = physics.castRayAndGetNormal;
let casts = 0;
physics.castRayAndGetNormal = function (...args) { casts++; return originalCast.apply(this, args); };
beginAimQueryBatch();
try {
  const first = resolveAimRay(world, physics, origin, direction, 10, body);
  assert.equal(resolveAimRay(world, physics, origin.clone(), direction.clone(), 10, body), first);
  assert.equal(casts, 1, 'Identical ADS/beam/fire queries must share one cast');
  resolveAimRay(world, physics, origin, direction, 11, body);
  assert.equal(casts, 2, 'Different ranges cannot share results');
  resolveAimRay(world, physics, origin, new Vector3(0.01, -1, 0).normalize(), 10, body);
  assert.equal(casts, 3, 'Spread and off-center rays must remain distinct');
  invalidateAimQueryBatch();
  resolveAimRay(world, physics, origin, direction, 10, body);
  assert.equal(casts, 4);
} finally { endAimQueryBatch(); }
resolveAimRay(world, physics, origin, direction, 10, body);
assert.equal(casts, 5, 'A previous frame result must never escape the batch');
const context = createSurfaceQueryContext();
const hit = PhysicsService.getSurfaceInfoInto(physics, origin, direction, 10, context);
assert.equal(hit, context);
assert.equal(context.hitPoint.y, 1);
const point = context.hitPoint;
PhysicsService.getSurfaceInfoInto(physics, origin, direction, 10, context);
assert.equal(context.hitPoint, point);
const other = createSurfaceQueryContext();
PhysicsService.getSurfaceInfoInto(physics, new Vector3(3, 5, 0), direction, 10, other);
assert.equal(context.hitPoint.x, 0, 'Query contexts must preserve owner independence');
assert.equal(PhysicsService.getSurfaceInfoInto(physics, origin, new Vector3(0, 1, 0), 10, context), null);
world.destroy();
physics.free();
clearEnemyProjectiles();
assert.equal(getEnemyProjectiles(), getEnemyProjectiles());
assert.equal(drainEnemyProjectileImpacts(), drainEnemyProjectileImpacts());
receiveEnemyProjectiles({ projectiles: [], impacts: [{ id: 'impact', position: { x: 1, y: 2, z: 3 } }] });
assert.equal(drainEnemyProjectileImpacts().length, 1);
assert.equal(drainEnemyProjectileImpacts().length, 0);
clearEnemyProjectiles();

const internals = SnowDepthField as unknown as {
  initialized: boolean; snowCameraCentered: boolean; backend: SnowDepthBackend | null;
};
const previous = { initialized: internals.initialized, snowCameraCentered: internals.snowCameraCentered, backend: internals.backend };
let restores = 0;
let flushes = 0;
try {
  internals.initialized = true;
  internals.snowCameraCentered = true;
  internals.backend = { prepared: true, restoreSnow: () => { restores++; }, flush: () => { flushes++; } } as unknown as SnowDepthBackend;
  SnowChunkStore.resetAll();
  const at = new Vector3(0, 500, 0);
  SnowChunkStore.stampPoint(0, 500, 0, 2);
  SnowDepthField.clearSnowAreas([{ centerWorld: at, radius: 2 }], false);
  SnowDepthField.clearSnowAreas([{ centerWorld: at, radius: 2 }], false);
  assert.equal(restores, 2);
  assert.equal(flushes, 0, 'Network restores must queue visual work without an immediate flush');
  assert.equal(SnowChunkStore.sample(0, 500, 0), 1, 'Gameplay snow restoration must remain immediate');
  SnowDepthField.clearSnowAreas([{ centerWorld: at, radius: 2 }]);
  assert.equal(flushes, 1, 'Local callers retain immediate flush semantics');
} finally {
  Object.assign(internals, previous);
}
console.log('Aim cache boundaries, independent surface outputs, idle projectile feed and ordered snow restore batching passed.');

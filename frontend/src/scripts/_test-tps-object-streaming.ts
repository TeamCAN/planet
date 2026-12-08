import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { createWorld } from 'koota';
import { ObjectColliderStream } from '../features/planet/objects/rendering/objectColliderStream';
import { registerStaticObjectQueries, castStaticObjectRay } from '../features/planet/objects/rendering/staticObjectQueries';
import { useBrokenObstacleStore } from '../features/planet/objects/stores/useBrokenObstacleStore';
import { resolveAimRay } from '../features/weapon/screenAim';
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
const ecs = createWorld();
let builds = 0;
const definition = { id: 'far-rock', position: [0, 0, 600] as const, radius: 2,
  descriptor: () => { builds++; return RAPIER.ColliderDesc.cuboid(2, 2, 2).setTranslation(0, 0, 600); } };
const unregister = registerStaticObjectQueries(world, [definition]);
const stream = new ObjectColliderStream<RAPIER.Collider>(collider => world.removeCollider(collider, true));
const unregisterStream = stream.register([{ ...definition, create: () => world.createCollider(definition.descriptor()) }]);
const settle = (anchor: [number, number, number], additional: [number, number, number][] = []) => {
  for (let i = 0; i < 200; i++) if (stream.update(anchor, () => 0, additional)) return;
  throw new Error('Stream did not settle');
};
try {
  settle([0, 0, 0]); assert.equal(world.colliders.len(), 0); assert.equal(builds, 0);
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  const hit = castStaticObjectRay(world, ray, 1500)!;
  assert.equal(hit.timeOfImpact, 598); assert.equal(builds, 1);
  const aim = resolveAimRay(ecs, world, new Vector3(), new Vector3(0, 0, 1), 1500, world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()));
  assert.equal(aim.point.z, 598); assert.equal(aim.cameraHit, null); assert(aim.obstacleHit);
  assert.equal(castStaticObjectRay(world, ray, 500), null);
  useBrokenObstacleStore.getState().breakObstacles(['far-rock']);
  assert.equal(castStaticObjectRay(world, ray, 1500), null);
  useBrokenObstacleStore.getState().restoreObstacle('far-rock');
  settle([0, 0, 0], [[0, 0, 600]]); assert.equal(world.colliders.len(), 1);
  world.step();
  assert.equal(world.castRay(ray, 1500, true)!.timeOfImpact, hit.timeOfImpact);
  settle([0, 0, 600]); assert.equal(world.colliders.len(), 1);
  settle([0, 0, -600]);
  for (let i = 0; i < 200 && world.colliders.len(); i++) stream.update([0, 0, -600], () => 0);
  assert.equal(world.colliders.len(), 0); assert.equal(castStaticObjectRay(world, ray, 1500)!.timeOfImpact, 598);
  unregister(); assert.equal(castStaticObjectRay(world, ray, 1500), null);
  console.log('TPS static queries preserve 1500m obstruction, exact shape hits, suppression, pinned anchors, teleport and cleanup');
} finally { unregister(); unregisterStream(); world.free(); ecs.destroy(); useBrokenObstacleStore.getState().reset(); }

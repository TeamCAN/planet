import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { calculateSnowballRadius } from '../features/snowball/score';
import { snowballSettings } from '../features/snowball/constants';
import { snowballsOverlap } from '../features/snowball/utils/snowballContact';
import { COLLISION_GROUPS } from '../global/constants';

const largeRadius = calculateSnowballRadius(2000);
const smallRadius = snowballSettings.initialRadius;
const largeCenter = new THREE.Vector3(0, 500 + largeRadius, 0);
const smallCenter = new THREE.Vector3(9.3, 500 + smallRadius, 0);

assert.ok(snowballsOverlap(smallCenter, smallRadius, largeCenter, largeRadius,
  snowballSettings.collisionMargin), '작은 눈덩이가 큰 눈덩이의 아래 표면에 닿으면 피격 판정');
smallCenter.x = 10.5;
assert.equal(snowballsOverlap(smallCenter, smallRadius, largeCenter, largeRadius,
  snowballSettings.collisionMargin), false, '표면 밖의 눈덩이는 피격 제외');

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
const playerBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
  .setTranslation(18, 501, 0));
const playerCollider = world.createCollider(RAPIER.ColliderDesc.capsule(0.3, 0.7)
  .setCollisionGroups(COLLISION_GROUPS.PLAYER), playerBody);
world.createCollider(RAPIER.ColliderDesc.ball(largeRadius)
  .setTranslation(0, 500 + largeRadius, 0)
  .setCollisionGroups(COLLISION_GROUPS.REMOTE_SNOWBALL));
world.step();
const controller = world.createCharacterController(0.01);
controller.computeColliderMovement(playerCollider, { x: -12, y: 0, z: 0 },
  RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, COLLISION_GROUPS.PLAYER);
const blockedMovement = controller.computedMovement().x;
const dashGroups = COLLISION_GROUPS.PLAYER & ~((COLLISION_GROUPS.REMOTE_SNOWBALL >>> 16) & 0xffff);
controller.computeColliderMovement(playerCollider, { x: -12, y: 0, z: 0 },
  RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, dashGroups);
assert.ok(controller.computedMovement().x < blockedMovement - 0.2,
  '대시 중 몸통은 큰 눈덩이를 통과해 자신의 눈덩이 접촉 지점까지 이동');
world.free();

console.log('Large snowball lower-surface contact passed.');

import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { hasJumpSupport } from '../features/player/groundProbe';
import { Character } from '../core/traits/CharacterRef';

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
const floor = world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.5, 10).setTranslation(0, 499.5, 0).setCollisionGroups(0x0001ffff));
const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 501.04, 0));
const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.5).setCollisionGroups(0x0002ffff), body);
world.step();
const up = { x: 0, y: 1, z: 0 };
assert.equal(hasJumpSupport(world, collider, body, up, 0), true);
assert.equal(hasJumpSupport(world, collider, body, up, 3), false, 'ascent cannot re-arm jump');
floor.setSensor(true);
assert.equal(hasJumpSupport(world, collider, body, up, 0), false, 'sensors cannot support jumps');
floor.setSensor(false); floor.setCollisionGroups(0x0400ffff);
assert.equal(hasJumpSupport(world, collider, body, up, 0), false, 'enemies cannot support jumps');
floor.setCollisionGroups(0x0008ffff);
assert.equal(hasJumpSupport(world, collider, body, up, 0), true, 'solid obstacles support jumps');
const character = new Character(world, collider, body);
let jumps = 0;
for (let i = 0; i < 240; i++) {
  const before = character.verticalVelocity;
  character.tryJump(true, 12);
  if (before <= 0 && character.verticalVelocity > 0) jumps++;
  character.move(new Vector3(), 1 / 60);
  world.step();
}
assert.ok(jumps >= 3 && jumps <= 6, `holding jump must repeat on landing, not in midair: ${jumps}`);
world.free();
console.log('Foot probe filters, ascent lock and repeated landing jumps passed.');

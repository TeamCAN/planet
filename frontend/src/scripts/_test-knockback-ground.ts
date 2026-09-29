import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { Character } from '../core/traits/CharacterRef';

await RAPIER.init();

for (const slope of [0, -1]) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const height = (x: number) => 500 + slope * x;
  world.createCollider(RAPIER.ColliderDesc.trimesh(
    new Float32Array([
      -20, height(-20), -20, 20, height(20), -20,
      -20, height(-20), 20, 20, height(20), 20,
    ]),
    new Uint32Array([0, 1, 2, 1, 3, 2]),
  ).setCollisionGroups(0x0001ffff));
  const clearance = slope === 0 ? 1.05 : 1.4;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(0, 500 + clearance, 0));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.3, 0.7)
    .setCollisionGroups(0x0002ffff), body);
  world.step();
  const character = new Character(world, collider, body);

  for (let frame = 0; frame < 30; frame++) {
    character.move(new Vector3(-0.15, 0, 0), 1 / 60);
    world.step();
    const position = body.translation();
    const minimumClearance = slope === 0 ? 0.98 : 1.25;
    assert.ok(position.y - height(position.x) > minimumClearance,
      `knockback crossed terrain: slope=${slope} frame=${frame}`);
    assert.ok(position.y < height(position.x) + 2,
      `knockback launched above terrain: slope=${slope} frame=${frame}`);
  }
  world.free();
}

console.log('Knockback movement follows flat and sloped terrain.');

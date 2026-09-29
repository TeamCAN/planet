import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Character } from '../core/traits/CharacterRef';
import { resolveKnockbackPosition } from '../features/network/resolveKnockbackPosition';

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
const vertices = new Float32Array([
  -20, 520, -20, 20, 480, -20, -20, 520, 20, 20, 480, 20,
]);
world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, new Uint32Array([0, 1, 2, 1, 3, 2]))
  .setCollisionGroups(0x0001ffff));
const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 501, 0));
const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.3, 0.7).setCollisionGroups(0x0002ffff), body);
world.step();

const character = { world, collider, rigidBody: body } as unknown as Character;
const underground = { x: -4.5, y: 500, z: 0 };
const corrected = resolveKnockbackPosition(character, underground);
assert.ok(corrected.y - (500 - corrected.x) > 1.28, 'capsule must stay above the uphill face');
const alreadySafe = { x: -4.5, y: 510, z: 0 };
assert.equal(resolveKnockbackPosition(character, alreadySafe), alreadySafe);
world.free();
console.log('Knockback target stays above the loaded slope.');

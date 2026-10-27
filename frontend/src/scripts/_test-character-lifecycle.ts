import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Character } from '../core/traits/CharacterRef';

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
for (let iteration = 0; iteration < 100; iteration++) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 502, 0));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.5), body);
  const character = new Character(world, collider, body);
  assert.equal(world.characterControllers.size, 1);
  character.dispose(); character.dispose();
  world.removeRigidBody(body);
  assert.equal(world.characterControllers.size, 0, `controller leak at respawn ${iteration}`);
  assert.equal(world.bodies.len(), 0);
  assert.equal(world.colliders.len(), 0);
}
const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 502, 0));
const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.5), body);
const original = body.translation;
body.translation = () => { throw new Error('partial initialization failure'); };
assert.throws(() => new Character(world, collider, body), /partial initialization failure/);
assert.equal(world.characterControllers.size, 0, 'constructor failure must release controller');
body.translation = original;
const recovered = new Character(world, collider, body);
recovered.dispose();
world.removeRigidBody(body);
world.free();
console.log('Character lifecycle tests passed: 100 respawns, duplicate cleanup, constructor failure and retry');

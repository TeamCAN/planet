import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import RAPIER from '@dimforge/rapier3d-compat';
import { Grenade, GrenadeRef } from '../core/traits/GrenadeRef';
import { queueGrenadeExplode } from '../features/network/networkEventQueue';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { useProgressionStore } from '../features/progression/useProgressionStore';
import { useGrenadeFxStore } from '../features/effects/explosion/useGrenadeFxStore';
import { updateGrenadeSystem } from '../features/weapon/systems/updateGrenadeSystem';
import { useFireFieldFxStore } from '../features/effects/fireField/useFireFieldFxStore';
import { clearSkillEffects } from '../features/progression/skillEffectQueue';
import type { SkillCast } from '../features/progression/types';

await RAPIER.init();
useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
useNetworkStore.setState({ playerId: 'local' });
const world = createWorld(), physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
const body = physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(20, 500, 0));
const collider = physics.createCollider(RAPIER.ColliderDesc.ball(.1), body);
const remote = new Grenade({ grenadeId: 'remote-grenade', ownerPeerId: 'other-player', throwableId: 'FRAG_GRENADE',
  rigidBody: body, collider, spawnedAt: performance.now() - 1000, remainingFuseMs: 0, isRemote: true, ignoreOwnerUntil: 0 });
world.spawn(GrenadeRef(remote));
try {
  useGrenadeFxStore.getState().clear();
  updateGrenadeSystem(world);
  assert.equal(remote.exploded, false, 'remote fuse must wait for owner instead of predicting a second explosion');
  const position = { x: 1, y: 500, z: 2 };
  queueGrenadeExplode({ grenadeId: remote.grenadeId, ownerPeerId: remote.ownerPeerId, position, explodedAt: Date.now(), explosionRadius: 14 });
  updateGrenadeSystem(world);
  assert.equal(remote.exploded, true);
  assert.equal(useGrenadeFxStore.getState().explosions.length, 1);
  assert.deepEqual(useGrenadeFxStore.getState().explosions[0].position, position, 'remote event position wins over divergent local physics');
  assert.equal(useGrenadeFxStore.getState().explosions[0].scale, 2, 'remote radius upgrades must be visible locally');
  queueGrenadeExplode({ grenadeId: 'not-rendered', ownerPeerId: 'other-player', position, explodedAt: Date.now(), explosionRadius: 10.5 });
  updateGrenadeSystem(world);
  assert.equal(useGrenadeFxStore.getState().explosions.at(-1)!.scale, 1.5, 'a missing projectile entity must still produce the remote explosion');
  queueGrenadeExplode({ grenadeId: 'older-client', ownerPeerId: 'other-player', position, explodedAt: Date.now() });
  updateGrenadeSystem(world);
  assert.equal(useGrenadeFxStore.getState().explosions.at(-1)!.scale, 1, 'older clients fall back to base radius');
  let sentRadius = 0;
  useNetworkStore.setState({ syncGrenadeExplode: payload => { sentRadius = payload.explosionRadius ?? 0; } });
  const previous = useProgressionStore.getState().snapshot;
  useProgressionStore.setState({ snapshot: { ...previous, stats: { ...previous.stats, grenadeRadius: 14 } } });
  const local = new Grenade({ grenadeId: 'local-grenade', ownerPeerId: 'local', throwableId: 'FRAG_GRENADE',
    rigidBody: body, collider, spawnedAt: 0, remainingFuseMs: 0, isRemote: false, ignoreOwnerUntil: 0 });
  world.spawn(GrenadeRef(local)); updateGrenadeSystem(world);
  assert.equal(sentRadius, 14, 'owner must relay upgraded visual radius');
  useProgressionStore.setState({ snapshot: previous });
  const fire: SkillCast = { id: 'grenade-fire', playerId: 'other-player', skillId: 'INFERNO', origin: position,
    radius: 8.4, targets: [{ x: 6000, y: 0, z: 0 }] };
  const fields = useFireFieldFxStore.getState();
  fields.addField(fire, 100);
  fields.drainExpired(6099);
  assert.equal(useFireFieldFxStore.getState().fields.length, 1, 'rank 3 field remains for the server duration');
  fields.drainExpired(6100);
  assert.equal(useFireFieldFxStore.getState().fields.length, 0, 'field stops at the server expiration');
  fields.addField(fire, 100); clearSkillEffects();
  assert.equal(useFireFieldFxStore.getState().fields.length, 0, 'leaving the session clears persistent fire');
  console.log('Remote grenade event visibility, upgraded radius, owner position, missing projectiles, fuse deduplication, field duration and session cleanup passed.');
} finally {
  world.destroy(); physics.free(); useGrenadeFxStore.getState().clear();
  useNetworkStore.setState({ syncGrenadeExplode: null }); clearSkillEffects();
}

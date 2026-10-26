import assert from 'node:assert/strict';
import { usePlayerHitStore } from '../features/player/damage/usePlayerHitStore';
import { createWorld } from 'koota';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { CharacterRef, type Character } from '../core/traits/CharacterRef';
import { IsPlayer } from '../core/traits/IsPlayer';
import { getDamageDirection, getDamageDirectionAngle, isRearDamageDirection } from '../features/player/damage/damageDirection';
import { useDamageFeedbackStore } from '../features/player/damage/useDamageFeedbackStore';
import { processPlayerDamageSystem } from '../features/player/systems/processPlayerDamageSystem';
import { usePlayerStatsStore } from '../features/player/stores/usePlayerStatsStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { pendingPlayerDamages, queuePlayerDamage } from '../features/network/networkEventQueue';
import type { PlayerDamagePayload } from '../features/network/types';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { getDamageFeedbackOpacity } from '../features/player/damage/damageFeedbackPresentation';
import { subscribeDamageFeedbackResets } from '../features/player/damage/damageFeedbackLifecycle';
import { useCameraStore } from '../features/camera/stores/useCameraStore';
import { useRemotePlayerStore } from '../features/player/stores/useRemotePlayerStore';

const up = new Vector3(0, 1, 0);
const identity = new Quaternion();
function near(actual: number | null, expected: number) {
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
}

// Cardinal and diagonal directions stay correct on every side of the planet.
for (const tilt of [0, Math.PI / 3, Math.PI / 2, Math.PI]) {
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), tilt);
  const normal = up.clone().applyQuaternion(rotation);
  const position = normal.clone().multiplyScalar(500);
  for (const angle of [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const offset = new Vector3(Math.sin(angle), 0, -Math.cos(angle)).applyQuaternion(rotation);
    const direction = getDamageDirection(position.clone().add(offset), position, normal);
    assert.ok(direction);
    near(getDamageDirectionAngle(direction, rotation, normal), angle);
  }
}
const rear = new Vector3(0, 0, 1);
near(getDamageDirectionAngle(rear, new Quaternion().setFromAxisAngle(up, Math.PI), up), 0);
near(getDamageDirectionAngle(new Vector3(0, 0, -1),
  new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2), up), 0);
assert.equal(getDamageDirection(up, new Vector3(), up), null);
assert.equal(getDamageDirection({ x: NaN, y: 0, z: 0 }, new Vector3(), up), null);
assert.equal(getDamageDirection(undefined, new Vector3(), up), null);
assert.equal(getDamageDirectionAngle(up, identity, up), null);
for (const degrees of [120, 150, 180, -120, -150]) {
  const radians = degrees * Math.PI / 180;
  assert.equal(isRearDamageDirection(new Vector3(Math.sin(radians), 0, -Math.cos(radians)), identity, up), true);
}
assert.equal(isRearDamageDirection(new Vector3(1, 0, 0), identity, up), false);
assert.equal(isRearDamageDirection(new Vector3(0, 0, -1), identity, up), false);

// Retained directions are snapshots; repeated hits merge and expired hits do not.
const feedback = useDamageFeedbackStore.getState();
const mutable = rear.clone();
feedback.push({ direction: mutable, damage: 10, kind: 'HITSCAN', createdAt: 0 });
mutable.set(1, 0, 0);
assert.deepEqual(useDamageFeedbackStore.getState().hits[0].direction?.toArray(), [0, 0, 1]);
feedback.push({ direction: rear, damage: 15, kind: 'HITSCAN', createdAt: 100 });
assert.equal(useDamageFeedbackStore.getState().hits[0].damage, 25);
for (const direction of [new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(-1, 0, 0)]) {
  feedback.push({ direction, damage: 10, kind: 'MELEE', createdAt: 200 });
}
assert.equal(useDamageFeedbackStore.getState().hits.length, 3);
feedback.push({ direction: null, damage: 5, kind: 'BLEED', createdAt: 1000 });
assert.equal(useDamageFeedbackStore.getState().hits.length, 1);
feedback.clear();

const visibleHit = { direction: rear, damage: 10, kind: 'HITSCAN' as const, createdAt: 1000 };
near(getDamageFeedbackOpacity(visibleHit, 1000), 1);
near(getDamageFeedbackOpacity(visibleHit, 1500), 1);
near(getDamageFeedbackOpacity(visibleHit, 1650), 0.5);
near(getDamageFeedbackOpacity(visibleHit, 1800), 0);
near(getDamageFeedbackOpacity(visibleHit, 10_000), 0);
near(getDamageFeedbackOpacity({ ...visibleHit, direction: null }, 1150), 0.5);
near(getDamageFeedbackOpacity({ ...visibleHit, direction: null }, 1300), 0);

const world = createWorld();
const position = new Vector3(0, 500, 0);
world.spawn(IsPlayer(), CharacterRef({ position, up } as unknown as Character));
useNetworkStore.setState({ playerId: 'local' });
useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
usePlayerDeathStore.setState({ status: 'alive' });
usePlayerStatsStore.setState({ health: 100, maxHealth: 100, serverHealthRevision: -1 });
const camera = new PerspectiveCamera();
useCameraStore.setState({ basicCameraRef: camera, isDebugCamera: false });
const hit: PlayerDamagePayload = { playerId: 'local', hp: 90, damage: 10, healthRevision: 1,
  sourcePosition: { x: 0, y: 500, z: 10 }, damageKind: 'HITSCAN' };
function apply(event: PlayerDamagePayload) {
  queuePlayerDamage(event);
  processPlayerDamageSystem(world);
}
try {
  apply(hit);
  const modelHit = usePlayerHitStore.getState().hits.local;
  assert.ok(modelHit);
  assert.deepEqual(modelHit.direction?.toArray(), [0, 0, 1]);
  assert.equal(useDamageFeedbackStore.getState().hits.length, 1);
  const rearDeadline = useDamageFeedbackStore.getState().rearHitUntil;
  near(rearDeadline - useDamageFeedbackStore.getState().hits[0].createdAt, 200);
  camera.quaternion.setFromAxisAngle(up, Math.PI);
  assert.equal(useDamageFeedbackStore.getState().rearHitUntil, rearDeadline, 'turning cannot change the impact-time rear classification');
  camera.quaternion.identity();
  position.z = 100; // Player movement cannot change the captured incoming vector.
  near(getDamageDirectionAngle(useDamageFeedbackStore.getState().hits[0].direction!, identity, up), Math.PI);
  position.z = 0;
  apply(hit);
  apply({ ...hit, healthRevision: 0 });
  apply({ ...hit, playerId: 'other' });
  assert.equal(useDamageFeedbackStore.getState().hits[0].damage, 10);
  assert.equal(useDamageFeedbackStore.getState().rearHitUntil, rearDeadline, 'duplicate hits cannot refresh the flash');
  assert.equal(usePlayerHitStore.getState().hits.local, modelHit);
  useRemotePlayerStore.setState({ remotePlayers: { other: { position: { x: 0, y: 500, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 }, scene: 'EMBER_PLANET' } } });
  apply({ ...hit, playerId: 'other', healthRevision: 2 });
  const remoteHit = usePlayerHitStore.getState().hits.other;
  assert.ok(remoteHit);
  apply({ ...hit, playerId: 'other', healthRevision: 2 });
  apply({ ...hit, playerId: 'other', healthRevision: 1 });
  assert.equal(usePlayerHitStore.getState().hits.other, remoteHit);
  apply({ ...hit, playerId: 'other', healthRevision: 3, initialSync: true });
  assert.equal(usePlayerHitStore.getState().hits.other, undefined);
  apply({ ...hit, playerId: 'other', healthRevision: 4, damageKind: 'BLEED' });
  assert.equal(usePlayerHitStore.getState().hits.other, undefined);
  apply({ ...hit, playerId: 'other', healthRevision: 5, damage: 200 });
  assert.equal(usePlayerHitStore.getState().hits.other.strength, 1);
  apply({ ...hit, playerId: 'other', healthRevision: 6, hp: 0 });
  assert.equal(usePlayerHitStore.getState().hits.other, undefined);
  feedback.clear();
  apply({ ...hit, healthRevision: 2, initialSync: true });
  apply({ ...hit, healthRevision: 3, damage: 0 });
  apply({ ...hit, healthRevision: 4, damage: NaN });
  assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
  assert.equal(useDamageFeedbackStore.getState().rearHitUntil, 0);
  apply({ ...hit, healthRevision: 5, sourcePosition: undefined, damageKind: undefined });
  assert.equal(useDamageFeedbackStore.getState().hits[0].direction, null);
  feedback.clear();
  apply({ ...hit, healthRevision: 6, damageKind: 'BLEED' });
  assert.equal(useDamageFeedbackStore.getState().hits[0].direction, null);
  apply({ ...hit, healthRevision: 7, hp: 0 });
  assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
  usePlayerDeathStore.setState({ status: 'alive' });
  useSceneStore.setState({ currentScene: 'PLANET' });
  apply({ ...hit, healthRevision: 8 });
  assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  camera.quaternion.setFromAxisAngle(up, Math.PI);
  apply({ ...hit, healthRevision: 9 });
  assert.equal(useDamageFeedbackStore.getState().rearHitUntil, 0, 'front hits cannot flash the mirror');
  camera.quaternion.identity();
  apply({ ...hit, healthRevision: 10 });
  const secondDeadline = useDamageFeedbackStore.getState().rearHitUntil;
  assert.ok(secondDeadline > 0);
  apply({ ...hit, healthRevision: 11, damageKind: 'BLEED' });
  assert.equal(useDamageFeedbackStore.getState().rearHitUntil, secondDeadline, 'bleed cannot refresh the flash');
  apply({ ...hit, healthRevision: 12, hp: 0 });
  assert.equal(useDamageFeedbackStore.getState().rearHitUntil, 0);
  usePlayerDeathStore.setState({ status: 'alive' });
  apply({ ...hit, healthRevision: 13, maxHealth: 300, hp: 290 });
  assert.equal(usePlayerStatsStore.getState().health, 290, 'server vitality rank 5 must be accepted');
  assert.equal(useDamageFeedbackStore.getState().hits.length, 1, 'high-vitality players must receive damage feedback');
  const acceptedRevision = usePlayerStatsStore.getState().serverHealthRevision;
  apply({ ...hit, healthRevision: 14, maxHealth: 301, hp: 290 });
  assert.equal(usePlayerStatsStore.getState().serverHealthRevision, acceptedRevision);
  apply({ ...hit, playerId: 'high-vitality-remote', healthRevision: 1, maxHealth: 300, hp: 290 });
  assert.equal(useRemotePlayerStore.getState().remoteHealth['high-vitality-remote'].hp, 290);
  feedback.clear();
  useSceneStore.setState({ currentScene: 'PLANET' });
} finally {
  world.destroy();
  pendingPlayerDamages.length = 0;
  feedback.clear();
  useCameraStore.setState({ basicCameraRef: null });
}
console.log('Damage directions, planet orientation, camera rotation, snapshots and authoritative feedback filtering passed.');

// HUD lifetime subscriptions cover local deaths, respawn, scene changes and network transitions.
feedback.push(visibleHit);
const stopResets = subscribeDamageFeedbackResets();
assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
try {
  feedback.push(visibleHit);
  usePlayerDeathStore.getState().triggerDeath('combat');
  assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
  feedback.push(visibleHit);
  usePlayerDeathStore.getState().markAlive();
  assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
  feedback.push(visibleHit);
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
  feedback.push(visibleHit);
  usePlayerHitStore.getState().push('local', rear, 10);
  useNetworkStore.setState({ roomId: 'new-room', connectionState: 'connected' });
  assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
  assert.deepEqual(usePlayerHitStore.getState().hits, {});
  usePlayerHitStore.getState().push('other', rear, 10);
  useRemotePlayerStore.getState().removeRemotePlayer('other');
  assert.equal(usePlayerHitStore.getState().hits.other, undefined);
  feedback.push(visibleHit);
  useNetworkStore.setState({ connectionState: 'disconnected' });
  assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
  feedback.push(visibleHit);
  usePlayerDeathStore.setState({ message: 'unrelated state update' });
  assert.equal(useDamageFeedbackStore.getState().hits.length, 1);
} finally {
  stopResets();
}
assert.equal(useDamageFeedbackStore.getState().hits.length, 0);
feedback.push(visibleHit);
useSceneStore.setState({ currentScene: 'PLANET' });
assert.equal(useDamageFeedbackStore.getState().hits.length, 1, 'unmount must remove reset subscriptions');
feedback.clear();
console.log('Damage fade timing and death, respawn, scene, connection and HUD lifetime resets passed.');

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SessionEventGate, PendingHits, PickupReceipts } from '../features/network/combatProtocol';
import * as queue from '../features/network/networkEventQueue';
import { processItemPickupResultSystem } from '../features/items/systems/processItemPickupResultSystem';
import { useItemEffectStore } from '../features/items/stores/useItemEffectStore';
import { WEAPON_DEFS } from '../features/weapon/weaponDefs';

const gate = new SessionEventGate();
const envelope = { sessionId: 'a', generation: 'first', sequence: 1 };
assert.equal(gate.accept(envelope), false);
gate.join('a', 'first');
assert.equal(gate.accept(envelope), true);
assert.equal(gate.accept(envelope), false);
assert.equal(gate.accept({ ...envelope, sequence: 3 }), true);
assert.equal(gate.accept({ ...envelope, sequence: 2 }), false);
gate.join('b', 'second');
assert.equal(gate.accept({ ...envelope, sequence: 99 }), false);
assert.equal(gate.accept({ sessionId: 'b', generation: 'second', sequence: 1 }), true);
gate.clear();
assert.equal(gate.accept(envelope), false);

const pending = new PendingHits<{ targetId: string; weaponId: string }>();
const hit = { targetId: 'enemy', weaponId: 'RIFLE' };
const result = { ...hit, shotId: '1', accepted: true, damage: 25, hp: 75, killed: false };
pending.add('1', hit, 0);
assert.deepEqual(pending.resolve(result, 150), hit);
assert.equal(pending.resolve(result, 151), undefined);
pending.add('1', hit, 200);
assert.equal(pending.resolve({ ...result, accepted: false }, 300), undefined);
pending.add('1', hit, 400);
assert.equal(pending.resolve(result, 2400), undefined);
pending.add('1', hit, 3000);
assert.equal(pending.resolve({ ...result, targetId: 'other' }, 3100), undefined);
pending.add('1', hit, 3200); pending.clear(); assert.equal(pending.size, 0);

const receipts = new PickupReceipts();
assert.equal(receipts.accept('item-2'), true);
assert.equal(receipts.accept('item-1'), true); // Pickup order differs from spawn order.
assert.equal(receipts.accept('item-2'), false);
receipts.clear(); assert.equal(receipts.accept('item-2'), true);

const enemy = { id: 'e', hp: 75, maxHp: 100, moveSpeed: 3.2, isElite: false,
  position: { x: 0, y: 500, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
queue.queueEnemyServerState([enemy]);
queue.clearPendingEnemyServerState(); // Consumption followed by scene unmount/remount.
queue.restoreServerSnapshots();
assert.equal(queue.pendingEnemyServerState?.[0].hp, 75);
queue.queueEnemyDeathEvent(enemy);
queue.restoreServerSnapshots();
assert.equal(queue.pendingEnemyServerState?.length, 0);
queue.queueEnemyServerState([]); // initialSync replaces, rather than merges.
assert.equal(queue.latestEnemySnapshots.size, 0);

let applied = 0;
const original = useItemEffectStore.getState().applyEffect;
useItemEffectStore.setState({ applyEffect: () => { applied++; } });
queue.queueItemServerState([]); // Despawn may precede the direct result.
queue.queueItemPickupResultEvent({ itemId: 'picked', itemType: 'DUMMY_DROP' });
queue.queueItemPickupResultEvent({ itemId: 'picked', itemType: 'DUMMY_DROP' });
queue.restoreServerSnapshots();
processItemPickupResultSystem(); processItemPickupResultSystem();
assert.equal(applied, 1);
for (let i = 0; i < 300; i++) queue.queueItemPickupResultEvent({ itemId: `bulk-${i}`, itemType: 'DUMMY_DROP' });
assert.equal(queue.pendingItemPickupResultEvents.length, 200);
processItemPickupResultSystem(); assert.equal(applied, 301);
useItemEffectStore.setState({ applyEffect: original });
queue.resetServerSnapshots();
assert.equal(queue.latestEnemySnapshots.size, 0);
assert.equal(queue.pendingEnemyDeaths.length, 0);

// Cross-language contract: changes to range/fire rate require updating both sides.
const runtime = readFileSync('../backend/src/main/java/com/example/planet_server/dedicated/DedicatedRoomRuntime.java', 'utf8');
const budget = readFileSync('../backend/src/main/java/com/example/planet_server/dedicated/CombatBudget.java', 'utf8');
for (const id of ['RIFLE', 'PISTOL'] as const) {
  assert.match(runtime, new RegExp(`HITSCAN_${id}_RANGE = ${WEAPON_DEFS[id].range};`));
  assert.match(budget, new RegExp(`case "${id}" -> 1000.0 / ${WEAPON_DEFS[id].fireRate}`));
}
console.log('Combat protocol, scene snapshots, pickup application and weapon contracts passed.');

// Contact HP and respawn must follow server results rather than client damage/invincibility.
const { useNetworkStore } = await import('../features/network/stores/useNetworkStore');
const { usePlayerDeathStore } = await import('../features/player/death/stores/usePlayerDeathStore');
const { usePlayerStatsStore } = await import('../features/player/stores/usePlayerStatsStore');
const { useRemotePlayerStore } = await import('../features/player/stores/useRemotePlayerStore');
const { useRemoteSnowballStore } = await import('../features/snowball/stores/useRemoteSnowballStore');
const { remoteNetworkSnowballs } = await import('../features/player/remotePlayerRegistry');
const { processPlayerDamageSystem } = await import('../features/player/systems/processPlayerDamageSystem');
let requests = 0;
let respawns = 0;
useNetworkStore.setState({ roomId: 'authority-test', connectionState: 'connected', requestPlayerRespawn: () => { requests++; } });
usePlayerDeathStore.getState().setRespawnHandler(() => { respawns++; return true; });
usePlayerStatsStore.setState({ health: 20, isInvincible: true });
queue.queuePlayerDamage({ hp: 88, damage: 12 });
processPlayerDamageSystem();
assert.equal(usePlayerStatsStore.getState().health, 88);
queue.queuePlayerDamage({ hp: 0, damage: 88 });
processPlayerDamageSystem();
assert.equal(usePlayerDeathStore.getState().status, 'dead');
assert.equal(usePlayerDeathStore.getState().respawnPlayer(), false);
assert.equal(requests, 1);
assert.equal(respawns, 0);
assert.equal(usePlayerDeathStore.getState().respawnPending, true);
queue.queuePlayerDamage({ hp: 100, damage: 0 });
processPlayerDamageSystem();
assert.equal(respawns, 1);
assert.equal(usePlayerDeathStore.getState().status, 'alive');
queue.queuePlayerDamage({ hp: 100, damage: 0 });
processPlayerDamageSystem();
assert.equal(respawns, 1);
useNetworkStore.setState({ roomId: '', requestPlayerRespawn: null });
usePlayerDeathStore.getState().setRespawnHandler(null);
useNetworkStore.setState({ playerId: 'local' });
const remoteSnowball = { ownerPeerId: 'remote', snowballId: 'ball', radius: 1 };
useRemoteSnowballStore.getState().updateSnowball(remoteSnowball);
remoteNetworkSnowballs.set('remote', remoteSnowball);
queue.pendingRemoteSnowballs.set('remote', remoteSnowball);
queue.queuePlayerDamage({ playerId: 'remote', hp: 0, damage: 100, healthRevision: 2 });
processPlayerDamageSystem();
assert.equal(useRemotePlayerStore.getState().remoteHealth.remote.hp, 0);
assert.equal(useRemoteSnowballStore.getState().snowballs.remote, undefined);
assert.equal(remoteNetworkSnowballs.has('remote'), false);
assert.equal(queue.pendingRemoteSnowballs.has('remote'), false);
assert.equal(usePlayerDeathStore.getState().status, 'alive');
queue.queuePlayerDamage({ playerId: 'remote', hp: 100, damage: 0, healthRevision: 1 });
processPlayerDamageSystem();
assert.equal(useRemotePlayerStore.getState().remoteHealth.remote.hp, 0);
queue.queuePlayerDamage({ playerId: 'remote', hp: 100, damage: 0, healthRevision: 3 });
processPlayerDamageSystem();
assert.equal(useRemotePlayerStore.getState().remoteHealth.remote.hp, 100);
useRemotePlayerStore.getState().clearRemoteHealth();
console.log('Server contact health and approved respawn passed.');

// Burst hits must remain distinct even when a single world snapshot covers them all.
const { useSceneStore } = await import('../scenes/stores/useSceneStore');
const fragments = await import('../features/enemy/slimeFragmentEvents');
useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
queue.resetServerSnapshots(); fragments.clearSlimeFragments();
const hitEvent = { id: 'slime', hitSequence: 1, position: { x: 0, y: 501, z: 0 },
  direction: { x: 0, y: 0, z: 1 }, weapon: 'PISTOL' as const, isElite: false, killed: false };
queue.queueEnemyHitEvent(hitEvent);
queue.queueEnemyHitEvent({ ...hitEvent, hitSequence: 2, killed: true });
queue.queueEnemyHitEvent(hitEvent);
const fragmentEvents = fragments.drainSlimeFragments();
assert.equal(fragmentEvents.length, 2);
assert.equal(fragmentEvents[1].killed, true);
assert.equal(fragmentEvents[1].weapon, 'PISTOL');
assert.ok(fragments.fragmentBurst(fragmentEvents[1]).count > fragments.fragmentBurst(fragmentEvents[0]).count);
queue.resetServerSnapshots();
assert.equal(queue.latestEnemyHits.size, 0);
console.log('Distinct room hit events, lethal fragments and replay suppression passed.');

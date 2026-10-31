import assert from 'node:assert/strict';
import { clearRemoteNetworkState } from '../features/network/clearRemoteNetworkState';
import { useChatStore } from '../features/social/chat/stores/useChatStore';
import { useItemEffectStore } from '../features/items/stores/useItemEffectStore';
import { isGameplayPlanet, keepsSession, sessionPlanet } from '../features/network/sessionPlanet';
import { SessionEventGate } from '../features/network/combatProtocol';
import { pendingItemPickups, pendingItemDebugSpawns, queueItemPickup, queueItemDebugSpawn,
  pendingRemoteTransforms, pendingPeerRemovals, resetServerSnapshots } from '../features/network/networkEventQueue';
import { prepareRemotePlayerVisuals } from '../features/player/prepareRemotePlayerVisuals';
import { useRemotePlayerStore } from '../features/player/stores/useRemotePlayerStore';

for (const scene of ['ENTRY', 'PLANET_SELECT', 'SESSION_SELECT']) {
  assert.equal(isGameplayPlanet(scene), false, `${scene} must not start auto-match`);
}
for (const planet of ['PLANET', 'EMBER_PLANET', 'SNOW', 'GAME']) {
  assert.equal(isGameplayPlanet(planet), true);
  assert.equal(sessionPlanet(planet, 'PLANET'), planet);
  assert.equal(keepsSession(planet, 'PLANET_SELECT'), false);
  assert.equal(keepsSession(planet, planet), true);
  assert.equal(keepsSession(planet, 'SESSION_SELECT'), true);
}
assert.equal(keepsSession('PLANET', 'EMBER_PLANET'), false);
assert.equal(keepsSession('EMBER_PLANET', 'PLANET'), false);
assert.equal(sessionPlanet('SESSION_SELECT', 'EMBER_PLANET'), 'EMBER_PLANET');
assert.equal(sessionPlanet('SESSION_SELECT', 'ENTRY'), 'PLANET');

// Late packets from another session cannot restore its state after switching.
const gate = new SessionEventGate();
gate.join('snow-a', 'generation-a');
assert.equal(gate.accept({ sessionId: 'snow-a', generation: 'generation-a', sequence: 1 }), true);
gate.clear();
assert.equal(gate.accept({ sessionId: 'snow-a', generation: 'generation-a', sequence: 2 }), false);
gate.join('snow-b', 'generation-b');
assert.equal(gate.accept({ sessionId: 'snow-a', generation: 'generation-a', sequence: 999 }), false);
assert.equal(gate.accept({ sessionId: 'snow-b', generation: 'generation-b', sequence: 1 }), true);

// An old room's queued pickup must not hide an identically named item in the new room.
queueItemPickup({ slotId: 'shared-slot', pickedAt: 1, pickedBy: 'old-player' });
queueItemDebugSpawn({ slotId: 'old-debug', itemType: 'SPEED_BOOST', position: { x: 0, y: 500, z: 0 }, up: { x: 0, y: 1, z: 0 } });
resetServerSnapshots();
assert.equal(pendingItemPickups.length, 0);
assert.equal(pendingItemDebugSpawns.length, 0);
const staged = { position: { x: 0, y: 500, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scene: 'EMBER_PLANET' };
pendingRemoteTransforms.set('prepare-peer', staged);
pendingRemoteTransforms.set('departed-peer', staged);
pendingPeerRemovals.add('departed-peer');
useRemotePlayerStore.getState().updateRemotePlayer('departed-peer', staged);
prepareRemotePlayerVisuals();
assert.equal(useRemotePlayerStore.getState().remotePlayers['prepare-peer'], staged);
assert.equal(useRemotePlayerStore.getState().remotePlayers['departed-peer'], undefined);
assert.equal(pendingRemoteTransforms.size, 2, 'visual preparation must preserve the gameplay queue');
assert.ok(pendingPeerRemovals.has('departed-peer'), 'visual preparation must not consume departures');
pendingRemoteTransforms.clear(); pendingPeerRemovals.clear();
useChatStore.getState().addMessage({ id: 'old-chat', senderId: 'old-player', senderName: 'Old',
  channel: 'global', content: 'Previous session', timestamp: 1 });
useItemEffectStore.getState().applyEffect('SPEED_BOOST');
assert.ok(useItemEffectStore.getState().speedBonusTimer > 0);
clearRemoteNetworkState();
assert.equal(useChatStore.getState().messages.length, 0);
assert.equal(useItemEffectStore.getState().speedBonusTimer, 0);
assert.equal(useItemEffectStore.getState().speedBoostMultiplier, 1);
console.log('Session and planet isolation checks passed.');

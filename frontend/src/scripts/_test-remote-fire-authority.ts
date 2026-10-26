import assert from 'node:assert/strict';
import { queueWeaponFire, queuePlayerDamage, pendingWeaponFires } from '../features/network/networkEventQueue';
import { processRemoteWeaponFireSystem } from '../features/weapon/systems/processRemoteWeaponFireSystem';
import { processPlayerDamageSystem } from '../features/player/systems/processPlayerDamageSystem';
import { usePlayerStatsStore } from '../features/player/stores/usePlayerStatsStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useWeaponFxStore } from '../features/weapon/stores/useWeaponFxStore';

useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
useNetworkStore.setState({ playerId: 'local', roomId: 'authority-test' });
usePlayerStatsStore.setState({ health: 1, maxHealth: 100, serverHealthRevision: -1 });
usePlayerDeathStore.setState({ status: 'alive' });
for (let shot = 0; shot < 20; shot++) queueWeaponFire({
  shotId: `remote-${shot}`, weaponId: 'RIFLE', origin: { x: 0, y: 502, z: 5 },
  direction: { x: 0, y: 0, z: -1 }, firedAt: Date.now(),
});
processRemoteWeaponFireSystem();
assert.equal(pendingWeaponFires.length, 0);
assert.equal(useWeaponFxStore.getState().fires.length, 20, 'remote tracers remain visible');
assert.equal(usePlayerStatsStore.getState().health, 1, 'remote fire cannot predict authoritative HP');
assert.equal(usePlayerDeathStore.getState().status, 'alive', 'lethal-looking fire cannot request death');

// Server rejects/ignores those shots or reports a different HP: client remains alive.
queuePlayerDamage({ playerId: 'local', hp: 88, damage: 0, healthRevision: 1 });
processPlayerDamageSystem();
assert.equal(usePlayerStatsStore.getState().health, 88);
assert.equal(usePlayerDeathStore.getState().status, 'alive');
queuePlayerDamage({ playerId: 'local', hp: 0, damage: 88, healthRevision: 2 });
processPlayerDamageSystem();
assert.equal(usePlayerDeathStore.getState().status, 'dead', 'server death is still applied');
console.log('Remote fire visuals and server-only health/death authority passed');

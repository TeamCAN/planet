import assert from 'node:assert/strict';
import { pendingPlayerDamages, queuePlayerDamage } from '../features/network/networkEventQueue';
import { processPlayerDamageSystem } from '../features/player/systems/processPlayerDamageSystem';
import { useKillFeedStore } from '../features/killFeed/stores/useKillFeedStore';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { usePlayerStatsStore } from '../features/player/stores/usePlayerStatsStore';
import { useRemotePlayerStore } from '../features/player/stores/useRemotePlayerStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';

useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
useNetworkStore.setState({ playerId: 'me', playerKills: { killer: 1, victim: 0, me: 0 } });
usePlayerStatsStore.setState({ health: 100, maxHealth: 100, serverHealthRevision: -1 });
usePlayerDeathStore.setState({ status: 'alive' });
useRemotePlayerStore.getState().clearRemoteHealth();
useKillFeedStore.getState().reset();
const death = { playerId: 'victim', killerId: 'killer', hp: 0, damage: 100, healthRevision: 1 };
try {
    queuePlayerDamage(death);
    processPlayerDamageSystem();
    assert.deepEqual(useKillFeedStore.getState().entries.map(({ killerId, victimId }) => ({ killerId, victimId })),
        [{ killerId: 'killer', victimId: 'victim' }]);
    // Duplicate revisions and a late-join snapshot must not replay a kill.
    queuePlayerDamage(death);
    queuePlayerDamage({ ...death, playerId: 'snapshot', initialSync: true });
    processPlayerDamageSystem();
    assert.equal(useKillFeedStore.getState().entries.length, 1);
    queuePlayerDamage({ ...death, playerId: 'me' });
    processPlayerDamageSystem();
    assert.equal(useKillFeedStore.getState().entries.length, 2);
    assert.equal(useKillFeedStore.getState().entries[1].victimId, 'me');
    assert.equal(usePlayerDeathStore.getState().status, 'dead');
    // Damage processing must never compute scores locally: only server snapshots own them.
    assert.deepEqual(useNetworkStore.getState().playerKills, { killer: 1, victim: 0, me: 0 });
} finally {
    pendingPlayerDamages.length = 0;
    useKillFeedStore.getState().reset();
}
console.log('Ember local/remote kill feed, snapshot filtering, replay suppression and server-owned scores passed.');

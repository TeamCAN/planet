import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { getNetworkSpawnPlayers } from '../features/spawn/getNetworkSpawnPlayers';
import { pickSpawnDirection, PLAYER_SPAWN_RADIUS } from '../features/spawn/playerSpawn';
import { useRemotePlayerStore } from '../features/player/stores/useRemotePlayerStore';
import {
  consumeWorldReplacement, pendingPeerRemovals, pendingRemoteTransforms,
  queueWorldReplacement, resetServerSnapshots,
} from '../features/network/networkEventQueue';
import type { NetworkTransform } from '../features/network/types';

const transform = (x: number, y: number, z: number): NetworkTransform => ({
  position: { x, y, z }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scene: 'PLANET',
});
const originalPlayers = useRemotePlayerStore.getState().remotePlayers;
try {
  const stale = transform(0, 500, 0);
  const latest = transform(500, 0, 0);
  useRemotePlayerStore.setState({ remotePlayers: { moving: stale, departed: stale } });
  pendingRemoteTransforms.set('moving', latest);
  pendingPeerRemovals.add('departed');
  assert.deepEqual(getNetworkSpawnPlayers(), { moving: latest }, 'Queued movement and removal must apply before gameplay drains events');
  assert.equal(pendingRemoteTransforms.size, 1, 'Planning must not consume gameplay events');

  queueWorldReplacement();
  assert.deepEqual(getNetworkSpawnPlayers(), {}, 'An empty initial sync must exclude stale players');
  pendingRemoteTransforms.set('new', latest);
  assert.deepEqual(getNetworkSpawnPlayers(), { new: latest }, 'Initial sync replaces the previous roster');
  const anchor = new Vector3(500, 0, 0);
  for (let i = 0; i < 200; i++) {
    const direction = pickSpawnDirection(getNetworkSpawnPlayers());
    assert.ok(direction.angleTo(anchor) <= Math.atan(PLAYER_SPAWN_RADIUS / anchor.length()) + 1e-10,
      'Entry must choose the same nearby radius as respawning, using the latest snapshot');
  }
  useRemotePlayerStore.setState({ remotePlayers: { new: latest } });
  consumeWorldReplacement();
  pendingRemoteTransforms.clear();
  assert.deepEqual(getNetworkSpawnPlayers(), { new: latest }, 'Drained and queued snapshots must agree');
  console.log('PASS: latest movement, removal, initial-sync replacement, nearby spawning, snapshot handoff');
} finally {
  useRemotePlayerStore.setState({ remotePlayers: originalPlayers });
  pendingRemoteTransforms.clear();
  pendingPeerRemovals.clear();
  resetServerSnapshots();
}

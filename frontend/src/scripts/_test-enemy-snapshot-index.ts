import assert from 'node:assert/strict';
import { queueEnemyServerState, pendingEnemyServerState } from '../features/network/networkEventQueue';
import { useEnemySpawnStore } from '../features/enemy/stores/useEnemySpawnStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { processEnemyServerStateSystem } from '../features/enemy/systems/processEnemyServerStateSystem';
import type { EnemyServerState } from '../features/network/types';

useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
const snapshot = (count: number): EnemyServerState[] => Array.from({ length: count }, (_, index) => ({
  id: `enemy-${index}`, hp: 100, maxHp: 100, moveSpeed: 3, isElite: false,
  position: { x: index, y: 502, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 },
}));
for (const count of [25, 50, 100, 200]) {
  useEnemySpawnStore.getState().reset();
  const initial = snapshot(count);
  queueEnemyServerState(initial); processEnemyServerStateSystem();
  const roster = useEnemySpawnStore.getState().enemies;
  let changes = 0;
  const stop = useEnemySpawnStore.subscribe(() => changes++);
  let idReads = 0;
  const reordered = [...initial].reverse().map(enemy => ({ ...enemy, position: { ...enemy.position, x: 999 } }));
  reordered.forEach(enemy => {
    const id = enemy.id;
    Object.defineProperty(enemy, 'id', { enumerable: true, get: () => { idReads++; return id; } });
  });
  queueEnemyServerState(reordered);
  idReads = 0;
  processEnemyServerStateSystem();
  assert.ok(idReads <= count * 2, `ID lookup must be linear for ${count} enemies, got ${idReads}`);
  assert.equal(useEnemySpawnStore.getState().enemies, roster, 'movement and ordering preserve roster identity');
  assert.equal(changes, 0);
  assert.equal(pendingEnemyServerState, null);
  queueEnemyServerState([...initial.slice(0, -1), { ...initial.at(-1)!, id: 'new' }]);
  processEnemyServerStateSystem();
  assert.equal(useEnemySpawnStore.getState().enemies[0], roster[0], 'adding/removing one enemy preserves others');
  queueEnemyServerState(initial.map((enemy, index) => index === 0 ? { ...enemy, isElite: true, type: 'RANGED' } : enemy));
  processEnemyServerStateSystem();
  const changed = useEnemySpawnStore.getState().enemies;
  assert.notEqual(changed[0], roster[0]); assert.equal(changed[0].type, 'RANGED');
  assert.equal(changed[1], roster[1]);
  queueEnemyServerState([]); processEnemyServerStateSystem();
  assert.equal(useEnemySpawnStore.getState().enemies.length, 0);
  stop();
}
console.log('Enemy snapshot index: stable roster, default type, additions/removals and metadata changes passed');

import {
  clearPendingEnemyServerState,
  pendingEnemyServerState,
} from "@/features/network/networkEventQueue";
import { useEnemySpawnStore } from "@/features/enemy/stores/useEnemySpawnStore";
import type { SpawnedEnemy } from "@/features/enemy/types";

// 서버 authoritative enemy:state / sync:initial.enemies 스냅샷을 store에 반영한다.
export function processEnemyServerStateSystem() {
  if (!pendingEnemyServerState) return;

  const current = useEnemySpawnStore.getState().enemies;
  const existing = new Map(current.map(enemy => [enemy.id, enemy]));
  if (current.length === pendingEnemyServerState.length
      && pendingEnemyServerState.every(next => {
        const previous = existing.get(next.id);
        return previous && next.isElite === previous.isElite && (next.type ?? "MELEE") === previous.type;
      })) {
    clearPendingEnemyServerState();
    return;
  }
  // Keep the existing entries as-is so one spawn or death does not re-render every enemy.
  const enemies: SpawnedEnemy[] = pendingEnemyServerState.map((enemy) => {
    const type = enemy.type ?? "MELEE";
    const previous = existing.get(enemy.id);
    if (previous && previous.isElite === enemy.isElite && previous.type === type) return previous;
    return {
      id: enemy.id,
      position: [enemy.position.x, enemy.position.y, enemy.position.z],
      isElite: enemy.isElite,
      type,
    };
  });

  useEnemySpawnStore.getState().setEnemies(enemies);
  clearPendingEnemyServerState();
}

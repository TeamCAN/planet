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
  if (current.length === pendingEnemyServerState.length
      && current.every(enemy => pendingEnemyServerState!.some(next => next.id === enemy.id
        && next.isElite === enemy.isElite && (next.type ?? "MELEE") === enemy.type))) {
    clearPendingEnemyServerState();
    return;
  }
  const enemies: SpawnedEnemy[] = pendingEnemyServerState.map((enemy) => ({
    id: enemy.id,
    position: [enemy.position.x, enemy.position.y, enemy.position.z],
    isElite: enemy.isElite,
    type: enemy.type ?? "MELEE",
  }));

  useEnemySpawnStore.getState().setEnemies(enemies);
  clearPendingEnemyServerState();
}

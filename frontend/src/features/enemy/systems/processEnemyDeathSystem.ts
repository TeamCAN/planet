import { pendingEnemyDeaths } from "@/features/network/networkEventQueue";
import { useEnemySpawnStore } from "@/features/enemy/stores/useEnemySpawnStore";

export function processEnemyDeathSystem() {
  if (pendingEnemyDeaths.length === 0) return;

  const deaths = pendingEnemyDeaths.splice(0);
  const { removeEnemy } = useEnemySpawnStore.getState();
  for (const death of deaths) {
    removeEnemy(death.id);
  }
}

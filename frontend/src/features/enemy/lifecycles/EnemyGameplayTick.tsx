import { useFrame } from "@react-three/fiber";
import { processEnemyDeathSystem } from "@/features/enemy/systems/processEnemyDeathSystem";
import { processEnemyServerStateSystem } from "@/features/enemy/systems/processEnemyServerStateSystem";

export function EnemyGameplayTick() {
  useFrame(() => {
    processEnemyDeathSystem();
    processEnemyServerStateSystem();
  }, -1);

  return null;
}

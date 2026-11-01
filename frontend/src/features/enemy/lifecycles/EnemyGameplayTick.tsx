import { useFrame } from "@react-three/fiber";
import { processEnemyDeathSystem } from "@/features/enemy/systems/processEnemyDeathSystem";
import { processEnemyServerStateSystem } from "@/features/enemy/systems/processEnemyServerStateSystem";
import { beginCpuSection, endCpuSection, recordCpuCounter } from '@/global/utils/cpuFrameProfiler';
import { useEnemySpawnStore } from '../stores/useEnemySpawnStore';

export function EnemyGameplayTick() {
  useFrame(() => {
    const scope = beginCpuSection('Enemy snapshot/death apply');
    try {
      processEnemyDeathSystem();
      processEnemyServerStateSystem();
      recordCpuCounter('Enemy model count', useEnemySpawnStore.getState().enemies.length);
    } finally { endCpuSection(scope); }
  }, -1);

  return null;
}

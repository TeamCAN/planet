import type { EnemyType } from "@/features/network/types";

export interface EnemySpawnConfig {
  id: string;
  position: [number, number, number];
  isElite?: boolean;
  type?: EnemyType;
}

export interface SpawnedEnemy {
  id: string;
  position: [number, number, number];
  isElite: boolean;
  type: EnemyType;
}

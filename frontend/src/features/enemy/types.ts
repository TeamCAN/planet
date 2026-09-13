export interface EnemySpawnConfig {
  id: string;
  position: [number, number, number];
  isElite?: boolean;
}

export interface SpawnedEnemy {
  id: string;
  position: [number, number, number];
  isElite: boolean;
}

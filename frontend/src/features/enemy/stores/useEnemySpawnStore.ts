import { create } from "zustand";
import type { SpawnedEnemy } from "@/features/enemy/types";

interface EnemySpawnState {
  enemies: SpawnedEnemy[];
  setEnemies: (enemies: SpawnedEnemy[]) => void;
  removeEnemy: (id: string) => void;
  reset: () => void;
}

export const useEnemySpawnStore = create<EnemySpawnState>((set) => ({
  enemies: [],
  setEnemies: (enemies) => set({ enemies }),
  removeEnemy: (id) => set((state) => ({
    enemies: state.enemies.filter((enemy) => enemy.id !== id),
  })),
  reset: () => set({ enemies: [] }),
}));

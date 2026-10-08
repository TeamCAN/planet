import { useEffect } from "react";
import { EnemyRenderer } from "@/features/enemy/EnemyRenderer";
import { restoreServerSnapshots } from "@/features/network/networkEventQueue";
import { useEnemySpawnStore } from "@/features/enemy/stores/useEnemySpawnStore";

export function EnemySpawner() {
  const enemies = useEnemySpawnStore((state) => state.enemies);

  useEffect(() => {
    restoreServerSnapshots();
    return () => {
      useEnemySpawnStore.getState().reset();
    };
  }, []);

  return (
    <>
      {enemies.map((enemy) => (
        <EnemyRenderer
          key={enemy.id}
          id={enemy.id}
          position={enemy.position}
          isElite={enemy.isElite}
          type={enemy.type}
        />
      ))}
    </>
  );
}

import { useEffect, useLayoutEffect, useRef } from "react";
import type { Group } from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { ProceduralPlayerModel } from '@/features/player/components/ProceduralPlayerModel';
import { ENEMY_BODY_COLOR } from './constants';
import { EnemyRenderer } from "@/features/enemy/EnemyRenderer";
import { restoreServerSnapshots } from "@/features/network/networkEventQueue";
import { useEnemySpawnStore } from "@/features/enemy/stores/useEnemySpawnStore";

// The server can spawn the first enemy only after the player's first transform.
// Prepare a visual alone: no fake enemy, collider, or network event is needed.
function EnemyPreparationModel() {
  const root = useRef<Group>(null);
  const material = useRef<MeshStandardNodeMaterial>(null);
  const speed = useRef(0);
  useLayoutEffect(() => { if (material.current) material.current.emissiveIntensity = 0; }, []);
  return <group name="enemy-preparation" visible={false} userData={{ prepareForGameplay: true }}>
    <ProceduralPlayerModel rootRef={root} primaryMaterialRef={material} motionSpeedRef={speed}
      bodyColor={ENEMY_BODY_COLOR} sampleGround={false} castShadow={false} sharedShaders compactEnemy />
  </group>;
}

export function EnemySpawner({ active = true }: { active?: boolean }) {
  const enemies = useEnemySpawnStore((state) => state.enemies);

  useEffect(() => {
    restoreServerSnapshots();
    return () => {
      useEnemySpawnStore.getState().reset();
    };
  }, []);

  return (
    <group name="enemy-visuals" visible={active} userData={{ prepareForGameplay: true }}>
      <EnemyPreparationModel />
      {enemies.map((enemy) => (
        <EnemyRenderer
          key={enemy.id}
          id={enemy.id}
          position={enemy.position}
          isElite={enemy.isElite}
          type={enemy.type}
          active={active}
        />
      ))}
    </group>
  );
}

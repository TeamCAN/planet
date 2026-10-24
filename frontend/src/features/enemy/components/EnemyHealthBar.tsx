import { ProjectedLabel } from '@/global/components/ProjectedLabels';
import { useFrame, useThree } from "@react-three/fiber";
import type { Entity } from "koota";
import { useWorld } from "koota/react";
import { useRef, useState } from "react";
import * as THREE from "three";
import { EnemyRef } from "@/core/traits/EnemyRef";

const HEALTH_BAR_VISIBLE_MS = 3000;
const HEALTH_BAR_MAX_DISTANCE = 45;
const _worldPosition = new THREE.Vector3();

interface EnemyHealthBarState {
  visible: boolean;
  ratio: number;
}

export function EnemyHealthBar({ enemyId }: { enemyId: string }) {
  const world = useWorld();
  const camera = useThree((state) => state.camera);
  const groupRef = useRef<THREE.Group>(null);
  const entityRef = useRef<Entity | null>(null);
  const displayedRef = useRef<EnemyHealthBarState>({ visible: false, ratio: 1 });
  const [barState, setBarState] = useState<EnemyHealthBarState>({ visible: false, ratio: 1 });

  useFrame(() => {
    if (!groupRef.current) return;

    // Look the entity up once and keep it: scanning every enemy from every bar each frame
    // was O(enemies^2).
    let entity = entityRef.current;
    if (!entity?.isAlive() || entity.get(EnemyRef)?.id !== enemyId) {
      entity = world.query(EnemyRef).find((candidate) => candidate.get(EnemyRef)?.id === enemyId) ?? null;
      entityRef.current = entity;
    }
    const enemy = entity?.get(EnemyRef);
    const found = enemy !== undefined;
    const hp = enemy?.hp ?? 0;
    const maxHp = enemy?.maxHp ?? 1;
    const lastHitAt = enemy?.lastHitAt ?? 0;

    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    const recentlyHit = performance.now() - lastHitAt < HEALTH_BAR_VISIBLE_MS;
    let visible = found && hp > 0 && ratio < 1 && recentlyHit;
    if (visible) {
      groupRef.current.getWorldPosition(_worldPosition);
      const m = camera.matrixWorld.elements;
      visible = (_worldPosition.x - m[12]) ** 2 + (_worldPosition.y - m[13]) ** 2 + (_worldPosition.z - m[14]) ** 2 <= HEALTH_BAR_MAX_DISTANCE ** 2;
    }
    const current = displayedRef.current;
    if (current.visible !== visible || (visible && Math.abs(current.ratio - ratio) >= 0.001)) {
      displayedRef.current = { visible, ratio };
      setBarState(displayedRef.current);
    }
  });

  return (
    <group ref={groupRef}>
      {barState.visible && (
        <ProjectedLabel distanceFactor={12} style={{ pointerEvents: "none" }}>
          <div
            style={{
              width: 42,
              height: 5,
              overflow: "hidden",
              borderRadius: 3,
              border: "1px solid rgba(255, 255, 255, 0.64)",
              background: "rgba(20, 8, 8, 0.72)",
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.28)",
            }}
          >
            <div
              style={{
                width: `${barState.ratio * 100}%`,
                height: "100%",
                background: barState.ratio > 0.35 ? "#7ddf8e" : "#ff684d",
              }}
            />
          </div>
        </ProjectedLabel>
      )}
    </group>
  );
}

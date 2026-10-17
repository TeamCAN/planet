import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { Entity } from "koota";
import { useWorld } from "koota/react";
import { useRef, useState } from "react";
import * as THREE from "three";
import { EnemyRef } from "@/core/traits/EnemyRef";

const HEALTH_BAR_VISIBLE_MS = 3000;
const HEALTH_BAR_MAX_DISTANCE = 45;
const _worldPosition = new THREE.Vector3();
const _screenPosition = new THREE.Vector3();

interface EnemyHealthBarState {
  visible: boolean;
  ratio: number;
}

export function EnemyHealthBar({ enemyId }: { enemyId: string }) {
  const world = useWorld();
  const camera = useThree((state) => state.camera);
  const groupRef = useRef<THREE.Group>(null);
  const entityRef = useRef<Entity | null>(null);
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

    groupRef.current.getWorldPosition(_worldPosition);
    const distance = _worldPosition.distanceTo(camera.position);
    _screenPosition.copy(_worldPosition).project(camera);

    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    const recentlyHit = performance.now() - lastHitAt < HEALTH_BAR_VISIBLE_MS;
    const onScreen = Math.abs(_screenPosition.x) <= 1.1 && Math.abs(_screenPosition.y) <= 1.1 && _screenPosition.z <= 1;
    const visible = found && ratio < 1 && recentlyHit && distance <= HEALTH_BAR_MAX_DISTANCE && onScreen;

    setBarState((current) => (
      current.visible === visible && Math.abs(current.ratio - ratio) < 0.001
        ? current
        : { visible, ratio }
    ));
  });

  return (
    <group ref={groupRef}>
      {barState.visible && (
        <Html center distanceFactor={12} style={{ pointerEvents: "none" }} zIndexRange={[10, 0]}>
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
        </Html>
      )}
    </group>
  );
}

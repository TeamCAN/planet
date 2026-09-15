import { useLayoutEffect, useRef, type RefObject } from "react";
import type { RapierRigidBody } from '@react-three/rapier';
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useTimeStore } from "@/features/time";

export function PlayerNightLight({ enabled = true, bodyRef }: { enabled?: boolean; bodyRef?: RefObject<RapierRigidBody | null> }) {
  const lightRef = useRef<THREE.PointLight>(null);
  const ownLightRef = useRef<THREE.PointLight>(null);
  const scene = useThree((state) => state.scene);
  useLayoutEffect(() => {
    const resident = scene.getObjectByName('resident-player-night-light') as THREE.PointLight | undefined;
    // 입장 시 조명 목록 변경에 따른 전체 재질 재컴파일 방지를 위한 상주 조명 재사용
    if (resident && ownLightRef.current) ownLightRef.current.visible = false;
    lightRef.current = resident ?? ownLightRef.current;
    return () => { if (resident) resident.intensity = 0; };
  }, [scene]);
  const isActive = useTimeStore((state) => state.phase !== "day");

  useFrame((_, delta) => {
    if (!lightRef.current) return;
    const body = bodyRef?.current;
    if (body) {
      const position = body.translation();
      const radius = Math.hypot(position.x, position.y, position.z);
      const offset = radius > 0.000001 ? 1 + 3 / radius : 1;
      lightRef.current.position.set(position.x * offset, position.y * offset, position.z * offset);
    }
    lightRef.current.intensity = THREE.MathUtils.damp(
      lightRef.current.intensity,
      isActive && enabled ? 8 : 0,
      2.5,
      delta,
    );
  });

  return (
    <pointLight
      ref={ownLightRef}
      position={[0, 3, 0]}
      color="#aebcff"
      intensity={0}
      distance={36}
      decay={2}
    />
  );
}

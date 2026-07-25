import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useTimeStore } from "@/features/time";

export function PlayerNightLight() {
  const lightRef = useRef<THREE.PointLight>(null);
  const isActive = useTimeStore((state) => state.phase !== "day");

  useFrame((_, delta) => {
    if (!lightRef.current) return;
    lightRef.current.intensity = THREE.MathUtils.damp(
      lightRef.current.intensity,
      isActive ? 14 : 0,
      2.5,
      delta,
    );
  });

  return (
    <pointLight
      ref={lightRef}
      position={[0, 3, 0]}
      color="#ffd29a"
      intensity={0}
      distance={42}
      decay={2}
    />
  );
}

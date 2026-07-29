import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getTimeLightState } from "./timeRuntime";

export function SunPositionGizmo() {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(() => {
    if (!groupRef.current) return;
    groupRef.current.position.copy(getTimeLightState().position);
  });

  return (
    <group ref={groupRef} renderOrder={1000}>
      <mesh>
        <sphereGeometry args={[70, 20, 20]} />
        <meshBasicMaterial
          color="#ffb347"
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[105, 5, 8, 48]} />
        <meshBasicMaterial
          color="#fff0a6"
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <axesHelper args={[260]} />
    </group>
  );
}

import { Canvas, useFrame } from "@react-three/fiber";
import { useRef, useMemo } from "react";
import * as THREE from "three";
import Geometry from "@/features/planet/Geometry";
import { planetSettings } from "@/features/planet/constants";

/* ─── 별 파티클 — Three.js 직접 생성 ─── */
function Stars() {
  const count = 2000;

  const geo = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi   = Math.acos(2 * Math.random() - 1);
      const r     = 9000 + Math.random() * 5000;
      positions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geometry;
  }, []);

  return (
    <points geometry={geo}>
      <pointsMaterial
        color="#ffffff"
        size={3.5}
        sizeAttenuation
        transparent
        opacity={0.80}
      />
    </points>
  );
}

/* ─── 행성 메시 (물리 없음) ─── */
function PlanetMesh() {
  const groupRef = useRef<THREE.Group>(null);
  const geo = useMemo(() => new Geometry(), []);

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.04;
    }
  });

  return (
    <group ref={groupRef}>
      {/* 눈 지형 */}
      <mesh geometry={geo.snowyPlanetGeometry}>
        <meshStandardMaterial
          color="#d4d4d4"
          roughness={1}
          metalness={0.05}
          flatShading
        />
      </mesh>

      {/* 바다 */}
      <mesh>
        <sphereGeometry args={[planetSettings.radius - 15, 64, 64]} />
        <meshStandardMaterial
          color="#05C3DD"
          transparent
          opacity={0.65}
        />
      </mesh>
    </group>
  );
}

/* ─── 씬 ─── */
function Scene() {
  return (
    <>
      <color attach="background" args={["#000000"]} />

      {/* 환경광 — 충분히 밝게 */}
      <ambientLight intensity={1.2} color="#c8d8ff" />

      {/* 태양광 — 우상단 */}
      <directionalLight position={[900, 700, 500]} intensity={3.0} color="#fff8ee" />

      {/* 림 라이트 */}
      <pointLight position={[-800, -200, -600]} color="#3366ff" intensity={1.0} />

      {/* 바다 보조광 */}
      <pointLight position={[0, -500, 400]} color="#05C3DD" intensity={0.8} />

      <Stars />
      <PlanetMesh />
    </>
  );
}

/* ─── 메인 ─── */
export default function PlanetBackground() {
  return (
    <Canvas
      frameloop="always"
      camera={{ position: [0, 180, 1620], fov: 48, near: 1, far: 50000 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 0,
      }}
    >
      <Scene />
    </Canvas>
  );
}

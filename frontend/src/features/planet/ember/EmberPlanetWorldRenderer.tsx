import { BallCollider, CuboidCollider, RigidBody, type RapierCollider } from "@react-three/rapier";
import { Environment } from "@react-three/drei";
import * as THREE from "three";
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { planetSettings } from "@/features/planet/constants";
import { TargetDummyRef } from "@/core/traits/TargetDummyRef";
import { COLLISION_GROUPS } from "@/global/constants";

interface SurfaceBoxProps {
  position: [number, number, number];
  size: [number, number, number];
  color: string;
}

function SurfaceBox({ position, size, color }: SurfaceBoxProps) {
  return (
    <RigidBody type="fixed" position={position} colliders={false} collisionGroups={COLLISION_GROUPS.OBSTACLE}>
      <CuboidCollider args={[size[0] / 2, size[1] / 2, size[2] / 2]} />
      <mesh castShadow receiveShadow>
        <boxGeometry args={size} />
        <meshStandardMaterial color={color} roughness={0.82} metalness={0.08} />
      </mesh>
    </RigidBody>
  );
}

function TargetDummy({ id, position }: { id: string; position: [number, number, number] }) {
  const world = useWorld();
  const colliderRef = useRef<RapierCollider | null>(null);
  const materialRef = useRef<THREE.MeshStandardMaterial>(null);

  useEffect(() => {
    const entity = world.spawn(TargetDummyRef({
      id,
      colliderHandle: colliderRef.current?.handle ?? null,
      flashUntil: 0,
      lastHitAt: 0,
    }));
    return () => entity.destroy();
  }, [id, world]);

  useFrame(() => {
    let flashUntil = 0;
    world.query(TargetDummyRef).updateEach(([target]) => {
      if (target.id !== id) return;
      flashUntil = target.flashUntil;
    });

    if (!materialRef.current) return;
    const isFlashing = performance.now() < flashUntil;
    materialRef.current.color.set(isFlashing ? "#fff4b0" : "#f7d36b");
    materialRef.current.emissive.set(isFlashing ? "#ff7a2b" : "#4a1508");
    materialRef.current.emissiveIntensity = isFlashing ? 1.2 : 0.25;
  });

  return (
    <RigidBody type="fixed" position={position} colliders={false} collisionGroups={COLLISION_GROUPS.TARGET_DUMMY}>
      <CuboidCollider
        args={[0.7, 1.2, 0.25]}
        ref={(collider) => {
          colliderRef.current = collider;
        }}
      />
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.4, 2.4, 0.5]} />
        <meshStandardMaterial ref={materialRef} color="#f7d36b" emissive="#4a1508" emissiveIntensity={0.25} roughness={0.68} />
      </mesh>
    </RigidBody>
  );
}

export default function EmberPlanetWorldRenderer() {
  return (
    <>
      <RigidBody type="fixed" colliders={false} collisionGroups={COLLISION_GROUPS.GROUND}>
        <BallCollider args={[planetSettings.radius]} />
        <mesh receiveShadow>
          <sphereGeometry args={[planetSettings.radius, 128, 128]} />
          <meshStandardMaterial
            color="#8f3923"
            roughness={0.92}
            metalness={0.02}
          />
        </mesh>
      </RigidBody>

      <mesh scale={1.018}>
        <sphereGeometry args={[planetSettings.radius, 128, 128]} />
        <meshStandardMaterial
          color="#ffd1a1"
          transparent
          opacity={0.08}
          roughness={0.95}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <SurfaceBox position={[0, planetSettings.radius + 0.8, -16]} size={[8, 1.6, 2.4]} color="#5b2418" />
      <SurfaceBox position={[8, planetSettings.radius + 1.25, -28]} size={[3.5, 2.5, 3.5]} color="#6f2c1d" />
      <SurfaceBox position={[-10, planetSettings.radius + 0.55, -34]} size={[7, 1.1, 3]} color="#432018" />
      <TargetDummy id="ember-dummy-center" position={[0, planetSettings.radius + 2.2, -42]} />
      <TargetDummy id="ember-dummy-right" position={[12, planetSettings.radius + 2.2, -52]} />
      <TargetDummy id="ember-dummy-left" position={[-14, planetSettings.radius + 2.2, -56]} />

      <Environment
        files={[
          "/assets/textures/skybox/px.png",
          "/assets/textures/skybox/nx.png",
          "/assets/textures/skybox/py.png",
          "/assets/textures/skybox/ny.png",
          "/assets/textures/skybox/pz.png",
          "/assets/textures/skybox/nz.png",
        ]}
      />
    </>
  );
}

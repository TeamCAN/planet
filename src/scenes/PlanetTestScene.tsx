import { useEffect, useRef } from "react";
import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { BallCollider, Physics, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useObstacleStore } from "@/ui/stores/useObstacleStore";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three"

// 동적 장애물 추적 컴포넌트
function DynamicSphereObstacle({ id, position }: { id: string; position: [number, number, number] }) {
  const rigidBodyRef = useRef<RapierRigidBody>(null);
  const updateObstacle = useObstacleStore((state) => state.updateObstacle);

  useFrame(() => {
    if (rigidBodyRef.current) {
      const pos = rigidBodyRef.current.translation();
      updateObstacle(id, [pos.x, pos.y, pos.z]);
    }
  });

  return (
    <RigidBody ref={rigidBodyRef} type="dynamic" position={position} colliders={false}>
      <BallCollider args={[5]} />
      <mesh receiveShadow castShadow>
        <sphereGeometry args={[5]}/>
        <meshStandardMaterial color={"#ddd"} side={2}/>
      </mesh>
    </RigidBody>
  );
}

// 동적 박스 장애물 추적 컴포넌트
function DynamicBoxObstacle({ id, position }: { id: string; position: [number, number, number] }) {
  const rigidBodyRef = useRef<RapierRigidBody>(null);
  const updateObstacle = useObstacleStore((state) => state.updateObstacle);

  useFrame(() => {
    if (rigidBodyRef.current) {
      const pos = rigidBodyRef.current.translation();
      updateObstacle(id, [pos.x, pos.y, pos.z]);
    }
  });

  return (
    <RigidBody ref={rigidBodyRef} type="dynamic" position={position}>
      <mesh receiveShadow castShadow>
        <boxGeometry />
        <meshStandardMaterial color={"#ddd"} side={2}/>
      </mesh>
    </RigidBody>
  );
}

export default function PlanetTestScene() {
  const lightRef = useRef(null!);
  const addObstacle = useObstacleStore((state) => state.addObstacle);
  const clearObstacles = useObstacleStore((state) => state.clearObstacles);

  useHelper(lightRef, THREE.DirectionalLightHelper, 1);

  useEffect(() => {
    // Clear previous obstacles
    clearObstacles();

    // Register obstacles for minimap (not the planet itself, as it's too large)
    // Floating sphere obstacle
    addObstacle({
      id: 'sphere-1',
      position: [0, planetSettings.radius + 10, 20],
      size: [10, 10, 10],
      type: 'sphere',
    });

    // Floating box obstacle
    addObstacle({
      id: 'box-1',
      position: [-15, planetSettings.radius + 10, 20],
      size: [1, 1, 1],
      type: 'box',
    });
  }, [addObstacle, clearObstacles]);

  return <>
    <Physics 
      gravity={[0, 0, 0]}
      interpolate={true}
    >
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <CameraRenderer />
      <PlayerRenderer position={[0, planetSettings.radius + 10, 0]}/>
      <SphereRenderer radius={planetSettings.radius}/>
      <DynamicSphereObstacle id="sphere-1" position={[0, planetSettings.radius + 10, 20]} />
      <DynamicBoxObstacle id="box-1" position={[-15, planetSettings.radius + 10, 20]} />
    </Physics>
    <ambientLight color={"white"} intensity={3}/>
  </>
}
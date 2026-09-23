import { useEffect, useRef } from 'react';
import { BallCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import { IsObstacle } from '@/core/traits/IsObstacle';
import { ObstacleRef } from '@/core/traits/ObstacleRef';
import { useObstacleStore } from '@/features/ui/stores/useObstacleStore';
import { ObstacleLayer } from '@/features/ui/stores/types';
import type * as THREE from 'three';
import { positionLocal } from 'three/tsl';
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';

const sphereShadowPositionNode = positionLocal.mul(0.98);

interface DynamicSphereObstacleProps {
  id: string;
  position: [number, number, number];
  radius?: number;
  layer?: ObstacleLayer;
}

// A dynamic (physics-driven) sphere obstacle that registers itself in the koota world and the obstacle store.
export function DynamicSphereObstacle({ id, position, radius = 5, layer = ObstacleLayer.Default }: DynamicSphereObstacleProps) {
  const kootaWorld = useWorld();
  const rigidBodyRef = useRef<RapierRigidBody>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const [positionX, positionY, positionZ] = position;

  // Register the obstacle entity and store entry on mount, and clean both up on unmount.
  useEffect(() => {
    if (!meshRef.current) return;
    const size: [number, number, number] = [radius * 2, radius * 2, radius * 2];

    const entity = kootaWorld.spawn(
      IsObstacle(),
      ObstacleRef({ id, size, type: 'sphere', layer }),
      ThreeRef(meshRef.current),
      ReceivesPlanetLightBounce(),
    );

    useObstacleStore.getState().addObstacle({
      id, position: [positionX, positionY, positionZ], size, type: 'sphere', layer,
    });

    return () => {
      entity.destroy();
      useObstacleStore.getState().removeObstacle(id);
    };
  }, [kootaWorld, id, layer, positionX, positionY, positionZ, radius]);

  // Sync the rigid body's live position into the obstacle store each frame.
  useFrame(() => {
    if (rigidBodyRef.current) {
      const pos = rigidBodyRef.current.translation();
      useObstacleStore.getState().updateObstacle(id, [pos.x, pos.y, pos.z]);
    }
  });

  return (
    <RigidBody ref={rigidBodyRef} type="dynamic" position={position} colliders={false}>
      <BallCollider args={[radius]} />
      <mesh ref={meshRef} receiveShadow castShadow>
        <sphereGeometry args={[radius, 64, 32]} />
        <StandardNodeMaterial color="#ddd" castShadowPositionNode={sphereShadowPositionNode} />
      </mesh>
    </RigidBody>
  );
}

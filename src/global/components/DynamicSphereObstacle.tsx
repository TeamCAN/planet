import { useEffect, useRef } from 'react';
import { BallCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import { IsObstacle } from '@/core/traits/IsObstacle';
import { ObstacleRef } from '@/core/traits/ObstacleRef';
import { useObstacleStore } from '@/features/ui/stores/useObstacleStore';
import { ObstacleLayer } from '@/features/ui/stores/types';

interface DynamicSphereObstacleProps {
  id: string;
  position: [number, number, number];
  radius?: number;
  layer?: ObstacleLayer;
}

export function DynamicSphereObstacle({ id, position, radius = 5, layer = ObstacleLayer.Default }: DynamicSphereObstacleProps) {
  const kootaWorld = useWorld();
  const rigidBodyRef = useRef<RapierRigidBody>(null);

  useEffect(() => {
    const size: [number, number, number] = [radius * 2, radius * 2, radius * 2];

    const entity = kootaWorld.spawn(
      IsObstacle(),
      ObstacleRef({ id, size, type: 'sphere', layer })
    );

    useObstacleStore.getState().addObstacle({
      id, position, size, type: 'sphere', layer,
    });

    return () => {
      entity.destroy();
      useObstacleStore.getState().removeObstacle(id);
    };
  }, [kootaWorld, id, radius, layer]);

  useFrame(() => {
    if (rigidBodyRef.current) {
      const pos = rigidBodyRef.current.translation();
      useObstacleStore.getState().updateObstacle(id, [pos.x, pos.y, pos.z]);
    }
  });

  return (
    <RigidBody ref={rigidBodyRef} type="dynamic" position={position} colliders={false}>
      <BallCollider args={[radius]} />
      <mesh receiveShadow castShadow>
        <sphereGeometry args={[radius]} />
        <meshStandardMaterial color={"#ddd"} side={2} />
      </mesh>
    </RigidBody>
  );
}

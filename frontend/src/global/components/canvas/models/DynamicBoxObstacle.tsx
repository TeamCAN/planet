import { useEffect, useRef } from 'react';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import { IsObstacle } from '@/core/traits/IsObstacle';
import { ObstacleRef } from '@/core/traits/ObstacleRef';
import { useObstacleStore } from '@/features/ui/stores/useObstacleStore';
import { ObstacleLayer } from '@/features/ui/stores/types';

interface DynamicBoxObstacleProps {
  id: string;
  position: [number, number, number];
  size?: [number, number, number];
  layer?: ObstacleLayer;
}

// A dynamic (physics-driven) box obstacle that registers itself in the koota world and the obstacle store.
export function DynamicBoxObstacle({ id, position, size = [1, 1, 1], layer = ObstacleLayer.Default }: DynamicBoxObstacleProps) {
  const kootaWorld = useWorld();
  const rigidBodyRef = useRef<RapierRigidBody>(null);

  // Register the obstacle entity and store entry on mount, and clean both up on unmount.
  useEffect(() => {
    const entity = kootaWorld.spawn(
      IsObstacle(),
      ObstacleRef({ id, size, type: 'box', layer })
    );

    useObstacleStore.getState().addObstacle({
      id, position, size, type: 'box', layer,
    });

    return () => {
      entity.destroy();
      useObstacleStore.getState().removeObstacle(id);
    };
  }, [kootaWorld, id, size, layer]);

  // Sync the rigid body's live position into the obstacle store each frame.
  useFrame(() => {
    if (rigidBodyRef.current) {
      const pos = rigidBodyRef.current.translation();
      useObstacleStore.getState().updateObstacle(id, [pos.x, pos.y, pos.z]);
    }
  });

  return (
    <RigidBody ref={rigidBodyRef} type="dynamic" position={position}>
      <mesh receiveShadow castShadow>
        <boxGeometry args={size} />
        <meshStandardMaterial color={"#ddd"} side={2} />
      </mesh>
    </RigidBody>
  );
}

import { useRef } from 'react';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import { useObstacleStore } from '@/features/ui/stores/useObstacleStore';

export function DynamicBoxObstacle({ id, position, size = [1, 1, 1] }: { id: string; position: [number, number, number]; size?: [number, number, number] }) {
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
        <boxGeometry args={size} />
        <meshStandardMaterial color={"#ddd"} side={2} />
      </mesh>
    </RigidBody>
  );
}

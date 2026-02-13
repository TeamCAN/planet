import { useRef } from 'react';
import { BallCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import { useObstacleStore } from '@/features/ui/stores/useObstacleStore';

export function DynamicSphereObstacle({ id, position, radius = 5 }: { id: string; position: [number, number, number]; radius?: number }) {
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
      <BallCollider args={[radius]} />
      <mesh receiveShadow castShadow>
        <sphereGeometry args={[radius]} />
        <meshStandardMaterial color={"#ddd"} side={2} />
      </mesh>
    </RigidBody>
  );
}

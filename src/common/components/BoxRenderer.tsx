import * as THREE from 'three';
import { RigidBody } from '@react-three/rapier';

const PhysicsBox = ({ position = [0, 5, 0] }: { position?: [number, number, number] }) => {
    return (
      <RigidBody
        type="dynamic"
        position={position}
        onCollisionEnter={(event) => {
          console.log('Box collided with:', event.other.rigidBodyObject?.name || 'unknown');
        }}
      >
        <mesh>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="orange" />
        </mesh>
      </RigidBody>
    );
};

export default function BoxRenderer() {
  return <PhysicsBox />;
}
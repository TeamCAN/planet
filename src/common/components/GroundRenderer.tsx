import * as THREE from 'three';
import { RigidBody } from '@react-three/rapier';

export default function GroundRenderer() {
  const rotation = new THREE.Euler(-Math.PI / 2, 0, 0);

  return (
    <RigidBody type="fixed" position={[0, -5, 0]} rotation={[rotation.x, rotation.y, rotation.z]}>
      <mesh>
        <planeGeometry args={[100, 100]} />
        <meshStandardMaterial color={"#888888"} side={2} />
      </mesh>
    </RigidBody>
  );
}
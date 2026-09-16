import * as THREE from 'three';
import { RigidBody } from '@react-three/rapier';
import { COLLISION_GROUPS } from '@/global/constants';

// A fixed, flat ground plane collider rotated to lie horizontally.
function Ground() {
  const rotation = new THREE.Euler(-Math.PI / 2, 0, 0);

  return (
    <RigidBody type="fixed" position={[0, -5, 0]} rotation={[rotation.x, rotation.y, rotation.z]} collisionGroups={COLLISION_GROUPS.GROUND}>
      <mesh receiveShadow>
        <planeGeometry args={[100, 100]} />
        <meshStandardMaterial color={"#888888"} side={2} />
      </mesh>
    </RigidBody>
  );
}

// Public wrapper that renders the ground.
export default function GroundRenderer() {
  return <Ground />;
}

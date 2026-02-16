import { RigidBody, BallCollider } from '@react-three/rapier';

function Sphere({radius} : {radius: number}) {
  return (
    <RigidBody type="fixed" position={[0, 0, 0]} colliders={"trimesh"}>
      <BallCollider args={[radius]} />
      <mesh receiveShadow>
        <sphereGeometry args={[radius, 64, 64]} />
        <meshStandardMaterial color={"#888888"} side={0} />
      </mesh>
    </RigidBody>
  );
}

export default function SphereRenderer({radius} : {radius: number}) {
  return <Sphere radius={radius}/>;
}
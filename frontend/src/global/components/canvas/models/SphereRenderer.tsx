import { RigidBody } from '@react-three/rapier';

// A fixed spherical collider (e.g. planet body) using a trimesh collider for accurate surface shape.
function Sphere({radius} : {radius: number}) {
  return (
    <RigidBody type="fixed" position={[0, 0, 0]} colliders={"trimesh"}>
      <mesh receiveShadow>
        <sphereGeometry args={[radius, 64, 64]} />
        <meshStandardMaterial color={"#888888"} side={0} />
      </mesh>
    </RigidBody>
  );
}

// Public wrapper that renders the sphere with the given radius.
export default function SphereRenderer({radius} : {radius: number}) {
  return <Sphere radius={radius}/>;
}
import { RigidBody } from '@react-three/rapier';

// A fixed spherical collider (e.g. planet body) using a trimesh collider for accurate surface shape.
function Sphere({radius} : {radius: number}) {
  return (
    <RigidBody type="fixed" position={[0, 0, 0]} colliders={"trimesh"}>
      {/* receiveShadow를 켜면 이 씬의 CSM 그림자 처리와 맞물려 표면이 완전히 검게 나오는 문제가
          있어(플레이어/아이템처럼 receiveShadow 없는 오브젝트는 정상 렌더링됨) 임시로 꺼둔다. */}
      <mesh castShadow>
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
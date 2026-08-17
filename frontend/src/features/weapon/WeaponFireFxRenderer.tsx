import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { pendingWeaponFires } from "@/features/network/networkEventQueue";
import { useWeaponFxStore, type WeaponFireFx, type WeaponImpactFx } from "@/features/weapon/stores/useWeaponFxStore";

const _origin = new THREE.Vector3();
const _direction = new THREE.Vector3();
const _midpoint = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

function WeaponTracer({ fire }: { fire: WeaponFireFx }) {
  const age = performance.now() - fire.receivedAt;
  const opacity = Math.max(0, 1 - age / 140);
  const length = fire.weaponId === "PISTOL" ? 28 : 20;

  _origin.set(fire.origin.x, fire.origin.y, fire.origin.z);
  _direction.set(fire.direction.x, fire.direction.y, fire.direction.z).normalize();
  _midpoint.copy(_origin).addScaledVector(_direction, length / 2);
  _quaternion.setFromUnitVectors(_up, _direction);

  return (
    <group position={_midpoint} quaternion={_quaternion}>
      <mesh>
        <cylinderGeometry args={[0.035, 0.01, length, 8]} />
        <meshBasicMaterial
          color={fire.remote ? "#7cf3ff" : "#ffbd7d"}
          transparent
          opacity={opacity}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, -length / 2, 0]}>
        <sphereGeometry args={[0.22, 12, 12]} />
        <meshBasicMaterial
          color={fire.remote ? "#b7f8ff" : "#ffd1a1"}
          transparent
          opacity={Math.max(0, 1 - age / 50)}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

function WeaponImpact({ impact }: { impact: WeaponImpactFx }) {
  const age = performance.now() - impact.receivedAt;
  const opacity = Math.max(0, 1 - age / 120);
  const scale = 0.35 + age / 120;

  return (
    <mesh position={[impact.position.x, impact.position.y, impact.position.z]} scale={scale}>
      <sphereGeometry args={[0.28, 12, 12]} />
      <meshBasicMaterial color="#ffefb8" transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

export default function WeaponFireFxRenderer() {
  const fires = useWeaponFxStore(state => state.fires);
  const impacts = useWeaponFxStore(state => state.impacts);

  useFrame(() => {
    if (pendingWeaponFires.length > 0) {
      const { addFire } = useWeaponFxStore.getState();
      pendingWeaponFires.splice(0).forEach((payload) => addFire(payload, true));
    }
    useWeaponFxStore.getState().drainExpired(performance.now());
  }, 1);

  return (
    <>
      {fires.map((fire) => (
        <WeaponTracer key={`${fire.remote ? "remote" : "local"}:${fire.shotId}:${fire.receivedAt}`} fire={fire} />
      ))}
      {impacts.map((impact) => (
        <WeaponImpact key={impact.id} impact={impact} />
      ))}
    </>
  );
}

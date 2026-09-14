import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { getHitFeelSettings } from "@/features/weapon/hitFeelSettings";
import { useWeaponFxStore, type VectorPayload, type WeaponDecalFx, type WeaponFireFx, type WeaponImpactFx } from "@/features/weapon/stores/useWeaponFxStore";

const _origin = new THREE.Vector3();
const _direction = new THREE.Vector3();
const _midpoint = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _decalNormal = new THREE.Vector3();
const _decalQuaternion = new THREE.Quaternion();
const _fallbackForward = new THREE.Vector3();
const IMPACT_SPARK_COUNT = 7;

function getNormalVector(normal: VectorPayload | null, fallback: THREE.Vector3) {
  if (normal) {
    _decalNormal.set(normal.x, normal.y, normal.z);
    if (_decalNormal.lengthSq() > 0.000001) return _decalNormal.normalize();
  }
  return _decalNormal.copy(fallback).normalize();
}

function WeaponTracer({ fire, now }: { fire: WeaponFireFx; now: number }) {
  const age = Math.max(0, now - fire.receivedAt);
  const opacity = Math.max(0, 1 - age / 140);
  let length = fire.weaponId === "PISTOL" ? 28 : 20;
  const visualOrigin = fire.muzzleOrigin ?? fire.origin;

  _origin.set(visualOrigin.x, visualOrigin.y, visualOrigin.z);
  _direction.set(fire.direction.x, fire.direction.y, fire.direction.z).normalize();
  if (fire.tracerTarget) {
    _direction.set(fire.tracerTarget.x, fire.tracerTarget.y, fire.tracerTarget.z).sub(_origin);
    length = Math.min(length, _direction.length());
    _direction.normalize();
  }
  _midpoint.copy(_origin).addScaledVector(_direction, length / 2);
  _quaternion.setFromUnitVectors(_up, _direction);

  return (
    <group position={[_midpoint.x, _midpoint.y, _midpoint.z]}
      quaternion={[_quaternion.x, _quaternion.y, _quaternion.z, _quaternion.w]}>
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

function WeaponImpact({ impact, now }: { impact: WeaponImpactFx; now: number }) {
  const age = Math.max(0, now - impact.receivedAt);
  const lifetime = getHitFeelSettings(impact.weaponId).impactMs;
  const t = Math.min(1, age / lifetime);
  const burst = 1 - Math.min(1, age / 70);
  const opacity = Math.max(0, 1 - t);
  const explosive = impact.kind === "target";
  const coreScale = (impact.critical ? 0.58 : 0.38) + burst * 0.36;
  const ringScale = (impact.critical ? 0.8 : 0.56) + t * (impact.critical ? 2.4 : 1.55);
  const color = impact.critical ? "#fff7cf" : "#ffd39a";
  const ringColor = impact.kind === "target" ? "#ffffff" : "#ffbd7d";
  const sparkDistance = (impact.weaponId === "PISTOL" ? 1.02 : 0.72) * (0.25 + t);

  return (
    <group position={[impact.position.x, impact.position.y, impact.position.z]}>
      {explosive && <>
        <mesh scale={0.4 + (1 - burst) * 2.8}>
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color="#fff5cf" transparent opacity={burst * 0.95} depthWrite={false} />
        </mesh>
        {Array.from({ length: 18 }, (_, index) => {
          const y = 1 - 2 * (index + 0.5) / 18;
          const radius = Math.sqrt(1 - y * y);
          const angle = index * 2.39996;
          const distance = 0.3 + (1 - Math.pow(1 - t, 3)) * (impact.weaponId === "PISTOL" ? 4.2 : 3.2);
          const size = (0.35 + (index % 4) * 0.14) * (0.7 + t);
          return <mesh key={index}
            position={[Math.cos(angle) * radius * distance, y * distance, Math.sin(angle) * radius * distance]}
            rotation={[index + t * 2, index * 0.7 + t, t * 3]} scale={size}>
            <boxGeometry args={[1, 1, 1]} />
            <meshBasicMaterial color={t < 0.2 ? "#fff0bd" : index % 3 === 0 ? "#5b5550" : "#ded9d0"}
              transparent opacity={opacity * 0.85} depthWrite={false} />
          </mesh>;
        })}
      </>}

      <mesh scale={coreScale}>
        <sphereGeometry args={[0.3, 12, 12]} />
        <meshBasicMaterial color={color} transparent opacity={Math.min(1, opacity + burst * 0.4)} depthWrite={false} />
      </mesh>
      <mesh scale={ringScale}>
        <ringGeometry args={[0.2, 0.28, 28]} />
        <meshBasicMaterial color={ringColor} transparent opacity={opacity * 0.68} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {Array.from({ length: IMPACT_SPARK_COUNT }, (_, index) => {
        const seed = impact.id.charCodeAt(index % impact.id.length) || 0;
        const angle = (index / IMPACT_SPARK_COUNT) * Math.PI * 2 + seed * 0.015;
        const x = Math.cos(angle) * sparkDistance;
        const y = Math.sin(angle) * sparkDistance;
        return (
          <mesh key={index} position={[x, y, (index % 3 - 1) * 0.08]} rotation={[0, 0, angle]} scale={[0.08 + burst * 0.08, 0.3 * opacity, 0.08]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
}

function WeaponDecal({ decal, fallbackNormal, now }: { decal: WeaponDecalFx; fallbackNormal: THREE.Vector3; now: number }) {
  const age = Math.max(0, now - decal.receivedAt);
  const lifetime = getHitFeelSettings(decal.weaponId).decalMs;
  const opacity = Math.max(0, 1 - age / lifetime);
  const normal = getNormalVector(decal.normal, fallbackNormal);
  _decalQuaternion.setFromUnitVectors(_up, normal);

  return (
    <mesh
      position={[decal.position.x + normal.x * 0.015, decal.position.y + normal.y * 0.015, decal.position.z + normal.z * 0.015]}
      quaternion={_decalQuaternion}
      scale={decal.weaponId === "PISTOL" ? 0.5 : 0.36}
    >
      <ringGeometry args={[0.18, 0.25, 18]} />
      <meshBasicMaterial color="#1b120f" transparent opacity={opacity * 0.62} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

export default function WeaponFireFxRenderer() {
  const now = useWeaponFxStore(state => state.frameTime);
  const fires = useWeaponFxStore(state => state.fires);
  const impacts = useWeaponFxStore(state => state.impacts);
  const decals = useWeaponFxStore(state => state.decals);
  const camera = useThree(state => state.camera);
  camera.getWorldDirection(_fallbackForward).negate();

  useFrame(() => {
    useWeaponFxStore.getState().drainExpired(performance.now());
  }, 1);

  return (
    <>
      {fires.map((fire) => (
        <WeaponTracer key={`${fire.remote ? "remote" : "local"}:${fire.shotId}:${fire.receivedAt}`} fire={fire} now={now} />
      ))}
      {impacts.map((impact) => (
        <WeaponImpact key={impact.id} impact={impact} now={now} />
      ))}
      {decals.map((decal) => (
        <WeaponDecal key={decal.id} decal={decal} fallbackNormal={_fallbackForward} now={now} />
      ))}
    </>
  );
}

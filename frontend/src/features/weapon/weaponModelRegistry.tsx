/* eslint-disable react-refresh/only-export-components -- 컴포넌트 레지스트리 함께 내보내기 */
import type { ComponentType } from "react";
import type { WeaponId } from "@/features/weapon/weaponDefs";
import { StandardNodeMaterial } from "@/features/graphic/materials/StandardNodeMaterial";

type HeldWeaponModelComponent = ComponentType;

function RifleModel() {
  return (
    <>
      <mesh position={[0, 0, 0.12]} scale={[0.2, 0.16, 0.78]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <StandardNodeMaterial color="#303737" roughness={0.7} metalness={0.25} />
      </mesh>
      <mesh position={[0, -0.18, -0.06]} scale={[0.14, 0.32, 0.2]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <StandardNodeMaterial color="#1c2024" roughness={0.82} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0.08, -0.2]} scale={[0.18, 0.08, 0.38]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <StandardNodeMaterial color="#181b1f" roughness={0.74} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0, 0.58]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.052, 0.48, 16]} />
        <StandardNodeMaterial color="#151719" roughness={0.42} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0, 0.84]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.055, 0.055, 0.06, 16]} />
        <meshBasicMaterial color="#ffb46f" />
      </mesh>
    </>
  );
}

function PistolModel() {
  return (
    <>
      <mesh position={[0, 0, 0.12]} scale={[0.16, 0.14, 0.5]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <StandardNodeMaterial color="#2c3238" roughness={0.7} metalness={0.25} />
      </mesh>
      <mesh position={[0, -0.18, -0.06]} scale={[0.11, 0.26, 0.16]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <StandardNodeMaterial color="#1c2024" roughness={0.82} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0, 0.58]} rotation={[Math.PI / 2, 0, 0]} scale={0.68} castShadow>
        <cylinderGeometry args={[0.04, 0.052, 0.48, 16]} />
        <StandardNodeMaterial color="#151719" roughness={0.42} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0, 0.84]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.055, 0.055, 0.06, 16]} />
        <meshBasicMaterial color="#ffb46f" />
      </mesh>
    </>
  );
}

function GrenadeModel() {
  return (
    <>
      <mesh position={[0, -0.02, 0.12]} scale={[0.28, 0.32, 0.28]} castShadow>
        <sphereGeometry args={[1, 18, 12]} />
        <StandardNodeMaterial color="#293136" roughness={0.65} metalness={0.12} />
      </mesh>
      <mesh position={[0, 0.27, 0.12]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.16, 0.018, 8, 18]} />
        <StandardNodeMaterial color="#c6b06d" roughness={0.42} metalness={0.45} />
      </mesh>
    </>
  );
}

export const weaponModelRegistry = {
  RIFLE: RifleModel,
  PISTOL: PistolModel,
  GRENADE: GrenadeModel,
} satisfies Record<WeaponId, HeldWeaponModelComponent>;

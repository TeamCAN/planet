/* eslint-disable react-refresh/only-export-components -- 컴포넌트 레지스트리 함께 내보내기 */
import type { ComponentType } from "react";
import type { SecondaryWeaponId } from "@/features/weapon/weaponDefs";
import { StandardNodeMaterial } from "@/features/graphic/materials/StandardNodeMaterial";

type Vec3 = [number, number, number];
const ALONG_BARREL: Vec3 = [Math.PI / 2, 0, 0];

function Block({ position, scale, color, metalness = 0.25 }: { position: Vec3; scale: Vec3; color: string; metalness?: number }) {
  return (
    <mesh position={position} scale={scale} castShadow>
      <boxGeometry args={[1, 1, 1]} />
      <StandardNodeMaterial color={color} roughness={0.7} metalness={metalness} />
    </mesh>
  );
}

// 총열처럼 앞(+z)을 향해 눕힌 원통
function Tube({ position, radius, length, color, endRadius = radius }: { position: Vec3; radius: number; length: number; color: string; endRadius?: number }) {
  return (
    <mesh position={position} rotation={ALONG_BARREL} castShadow>
      <cylinderGeometry args={[endRadius, radius, length, 14]} />
      <StandardNodeMaterial color={color} roughness={0.45} metalness={0.55} />
    </mesh>
  );
}

function Glow({ position, radius, length, color }: { position: Vec3; radius: number; length: number; color: string }) {
  return (
    <mesh position={position} rotation={ALONG_BARREL}>
      <cylinderGeometry args={[radius, radius, length, 14]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

// 모든 모델의 총구는 기존 총기와 같은 z = 0.87 부근에서 끝난다(HELD_WEAPON_MUZZLE_LENGTH).
function LaserModel() {
  return (
    <>
      <Block position={[0, 0, 0.1]} scale={[0.18, 0.2, 0.6]} color="#2a3340" />
      <Block position={[0, -0.18, -0.08]} scale={[0.12, 0.28, 0.16]} color="#1c2024" />
      <Tube position={[0, 0.02, 0.58]} radius={0.05} length={0.5} color="#1a2029" />
      <Glow position={[0, 0.12, 0.1]} radius={0.03} length={0.5} color="#6cf2ff" />
      <Glow position={[0, 0.02, 0.84]} radius={0.06} length={0.06} color="#6cf2ff" />
    </>
  );
}

function GatlingModel() {
  const barrels: Vec3[] = [[0.06, 0.06, 0.5], [-0.06, 0.06, 0.5], [0.06, -0.06, 0.5], [-0.06, -0.06, 0.5]];
  return (
    <>
      <Block position={[0, 0, -0.02]} scale={[0.28, 0.28, 0.4]} color="#30363b" />
      <Block position={[0, -0.26, -0.02]} scale={[0.2, 0.24, 0.26]} color="#4a4326" />
      {barrels.map((position) => (
        <Tube key={position.join()} position={position} radius={0.035} length={0.68} color="#15181b" />
      ))}
      <Tube position={[0, 0, 0.8]} radius={0.13} length={0.08} color="#22272b" />
    </>
  );
}

function RpgModel() {
  return (
    <>
      <Tube position={[0, 0.02, 0.05]} radius={0.075} length={1.2} color="#4b5a36" />
      <Block position={[0, -0.18, 0.0]} scale={[0.1, 0.26, 0.14]} color="#5a3d24" metalness={0.05} />
      <Tube position={[0, 0.02, -0.6]} radius={0.13} length={0.2} color="#3c482c" endRadius={0.075} />
      <Tube position={[0, 0.02, 0.74]} radius={0.11} length={0.26} color="#6b7a3a" endRadius={0.02} />
    </>
  );
}

function SniperModel() {
  return (
    <>
      <Block position={[0, 0, 0.02]} scale={[0.16, 0.15, 0.7]} color="#2b302c" />
      <Block position={[0, -0.03, -0.44]} scale={[0.13, 0.2, 0.3]} color="#3d2f22" metalness={0.05} />
      <Block position={[0, -0.18, -0.08]} scale={[0.11, 0.26, 0.14]} color="#1c2024" />
      <Tube position={[0, 0, 0.6]} radius={0.032} length={0.5} color="#151719" />
      <Tube position={[0, 0.15, 0.04]} radius={0.05} length={0.4} color="#101214" />
      <Glow position={[0, 0.15, 0.25]} radius={0.04} length={0.02} color="#7fd0ff" />
    </>
  );
}

function KatanaModel() {
  return (
    <>
      <Block position={[0, 0, -0.1]} scale={[0.06, 0.07, 0.34]} color="#22252b" metalness={0.1} />
      <Block position={[0, 0, 0.08]} scale={[0.16, 0.16, 0.03]} color="#b79a52" metalness={0.6} />
      <Block position={[0, 0, 0.48]} scale={[0.02, 0.08, 0.78]} color="#dfe9f2" metalness={0.85} />
    </>
  );
}

// 권총 모델은 weaponModelRegistry.PISTOL이 맡는다.
export const secondaryWeaponModelRegistry = {
  LASER: LaserModel,
  GATLING: GatlingModel,
  RPG: RpgModel,
  SNIPER: SniperModel,
  KATANA: KatanaModel,
} satisfies Record<Exclude<SecondaryWeaponId, "PISTOL">, ComponentType>;

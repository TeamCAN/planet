import { trait } from "koota";
import type { RapierRigidBody } from "@react-three/rapier";
import type { WeaponId } from "@/features/weapon/weaponDefs";

type EnemyVec3 = { x: number; y: number; z: number };

export interface EnemyAuthoritativeState {
  id: string;
  hp: number;
  maxHp: number;
  isElite: boolean;
  targetId: string | null;
  moveSpeed: number;
  nextContactDamageAt: number;
  nextTerrainSnapAt: number;
  terrainSnapPosition: EnemyVec3 | null;
  terrainSnapUp: EnemyVec3 | null;
}

export interface EnemyLocalPresentationState {
  colliderHandle: number | null;
  rigidBody: RapierRigidBody | null;
  motionSpeedRef: { current: number } | null;
  lastHitAt: number;
  flashUntil: number;
  hitStopUntil: number;
  hitReactUntil: number;
  lastHitDirection: EnemyVec3;
  lastHitWeaponId: WeaponId;
}

export type EnemyState = EnemyAuthoritativeState & EnemyLocalPresentationState;

export const EnemyRef = trait(
  (): EnemyState => ({
    // Server-owned state, applied from dedicated enemy snapshots.
    id: "",
    hp: 100,
    maxHp: 100,
    isElite: false,
    targetId: null as string | null,
    moveSpeed: 3.2,
    nextContactDamageAt: 0,
    nextTerrainSnapAt: 0,
    terrainSnapPosition: null as EnemyVec3 | null,
    terrainSnapUp: null as EnemyVec3 | null,

    // Client-local state: rendering, physics handles, and presentation timing.
    colliderHandle: null as number | null,
    rigidBody: null as RapierRigidBody | null,
    motionSpeedRef: null as { current: number } | null,
    lastHitAt: 0,
    flashUntil: 0,
    hitStopUntil: 0,
    hitReactUntil: 0,
    lastHitDirection: { x: 0, y: 0, z: 1 },
    lastHitWeaponId: "RIFLE" as WeaponId,
  }),
);

import type { World } from "koota";
import * as THREE from "three";
import { Ray, type World as RapierWorld } from "@dimforge/rapier3d-compat";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { pendingWeaponFires } from "@/features/network/networkEventQueue";
import { usePlayerDeathStore } from "@/features/player/death";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { isLocalPlayerSpawnProtected } from "@/features/spawn/stores/useSpawnProtectionStore";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { SECONDARY_WEAPON_DEFS, WEAPON_DEFS } from "@/features/weapon/weaponDefs";

// Ray hits GROUND(0x0001), PLAYER(0x0002), OBSTACLE(0x0008).
const REMOTE_FIRE_RAY_GROUPS = (0x8000 << 16) | 0x000b;
const REMOTE_RIFLE_DAMAGE = 18;

const _origin = new THREE.Vector3();
const _direction = new THREE.Vector3();

function getColliderRigidBodyHandle(collider: { parent?: () => { handle: number } | null }) {
  return collider.parent?.()?.handle ?? null;
}

export function processRemoteWeaponFireSystem(world: World, rapierWorld: RapierWorld) {
  if (pendingWeaponFires.length === 0) return;

  const payloads = pendingWeaponFires.splice(0);
  const { addFire } = useWeaponFxStore.getState();
  const playerStats = usePlayerStatsStore.getState();

  let localPlayerRigidBodyHandle: number | null = null;
  world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
    localPlayerRigidBodyHandle = character.rigidBody.handle;
  });

  payloads.forEach((payload) => {
    // 보조무기 슬롯은 종결 무기일 수 있다. 모르는 값이면 권총으로 본다.
    const secondary = SECONDARY_WEAPON_DEFS[payload.secondary ?? "PISTOL"] ?? SECONDARY_WEAPON_DEFS.PISTOL;
    const usesSecondary = payload.weaponId === "PISTOL";
    // 근접 돌진은 총알이 없다. 궤적도 피해도 만들지 않는다.
    if (usesSecondary && secondary.dashDistance > 0) return;

    addFire(payload, true);
    if (localPlayerRigidBodyHandle === null || usePlayerDeathStore.getState().status === "dead"
      || isLocalPlayerSpawnProtected()) return;

    _origin.set(payload.origin.x, payload.origin.y, payload.origin.z);
    _direction.set(payload.direction.x, payload.direction.y, payload.direction.z).normalize();

    // muzzleOrigin is visual-only for remote fire; damage keeps the existing camera-origin authority.
    const hit = rapierWorld.castRay(
      new Ray(_origin, _direction),
      usesSecondary ? secondary.range : WEAPON_DEFS.RIFLE.range,
      true,
      undefined,
      REMOTE_FIRE_RAY_GROUPS,
    );
    const hitRigidBodyHandle = hit ? getColliderRigidBodyHandle(hit.collider) : null;
    if (!hit || hitRigidBodyHandle !== localPlayerRigidBodyHandle) return;

    // 서버 확정 전의 예측 피해. 내 방어 증강만큼 줄여, 실제보다 크게 깎여 먼저 죽은 것처럼 보이지 않게 한다.
    const predicted = (usesSecondary ? secondary.playerDamage : REMOTE_RIFLE_DAMAGE)
      * useProgressionStore.getState().snapshot.stats.pvpDamageTaken;
    const nextHealth = playerStats.applyDamage(predicted);
    if (nextHealth <= 0) {
      usePlayerDeathStore.getState().triggerDeath("combat");
    }
  });
}

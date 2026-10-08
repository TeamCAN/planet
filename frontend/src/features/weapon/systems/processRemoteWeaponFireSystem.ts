import type { World } from "koota";
import * as THREE from "three";
import { Ray, type World as RapierWorld } from "@dimforge/rapier3d-compat";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { pendingWeaponFires } from "@/features/network/networkEventQueue";
import { usePlayerDeathStore } from "@/features/player/death";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { isLocalPlayerSpawnProtected } from "@/features/spawn/stores/useSpawnProtectionStore";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";

// Ray hits GROUND(0x0001), PLAYER(0x0002), OBSTACLE(0x0008).
const REMOTE_FIRE_RAY_GROUPS = (0x8000 << 16) | 0x000b;
const REMOTE_FIRE_DAMAGE = {
  RIFLE: 18,
  PISTOL: 35,
} as const;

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
    addFire(payload, true);
    if (localPlayerRigidBodyHandle === null || usePlayerDeathStore.getState().status === "dead"
      || isLocalPlayerSpawnProtected()) return;

    _origin.set(payload.origin.x, payload.origin.y, payload.origin.z);
    _direction.set(payload.direction.x, payload.direction.y, payload.direction.z).normalize();

    // muzzleOrigin is visual-only for remote fire; damage keeps the existing camera-origin authority.
    const hit = rapierWorld.castRay(
      new Ray(_origin, _direction),
      payload.weaponId === "PISTOL" ? 1200 : 900,
      true,
      undefined,
      REMOTE_FIRE_RAY_GROUPS,
    );
    const hitRigidBodyHandle = hit ? getColliderRigidBodyHandle(hit.collider) : null;
    if (!hit || hitRigidBodyHandle !== localPlayerRigidBodyHandle) return;

    const nextHealth = playerStats.applyDamage(REMOTE_FIRE_DAMAGE[payload.weaponId]);
    if (nextHealth <= 0) {
      usePlayerDeathStore.getState().triggerDeath("combat");
    }
  });
}

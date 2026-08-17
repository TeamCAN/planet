import type { World } from "koota";
import * as THREE from "three";
import { Ray, type World as RapierWorld } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { pendingWeaponFires } from "@/features/network/networkEventQueue";
import { usePlayerDeathStore } from "@/features/player/death";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";

const REMOTE_FIRE_RAY_GROUPS = (0x8000 << 16) | 0x000b;
const REMOTE_FIRE_DAMAGE = {
  RIFLE: 18,
  PISTOL: 35,
} as const;

const _origin = new THREE.Vector3();
const _direction = new THREE.Vector3();

export function processRemoteWeaponFireSystem(world: World, rapierWorld: RapierWorld) {
  if (pendingWeaponFires.length === 0) return;

  const payloads = pendingWeaponFires.splice(0);
  const { addFire } = useWeaponFxStore.getState();
  const playerDeath = usePlayerDeathStore.getState();
  const playerStats = usePlayerStatsStore.getState();

  let localPlayerColliderHandle: number | null = null;
  world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
    localPlayerColliderHandle = character.characterCollider.handle;
  });

  payloads.forEach((payload) => {
    addFire(payload, true);
    if (localPlayerColliderHandle === null || playerDeath.status === "dead") return;

    _origin.set(payload.origin.x, payload.origin.y, payload.origin.z);
    _direction.set(payload.direction.x, payload.direction.y, payload.direction.z).normalize();

    const hit = rapierWorld.castRay(
      new Ray(_origin, _direction),
      payload.weaponId === "PISTOL" ? 1200 : 900,
      true,
      undefined,
      REMOTE_FIRE_RAY_GROUPS,
    );
    if (!hit || hit.collider.handle !== localPlayerColliderHandle) return;

    const nextHealth = playerStats.applyDamage(REMOTE_FIRE_DAMAGE[payload.weaponId]);
    if (nextHealth <= 0) {
      usePlayerDeathStore.getState().triggerDeath("combat");
    }
  });
}

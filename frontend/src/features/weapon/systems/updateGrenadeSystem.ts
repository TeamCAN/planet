import type { World } from "koota";
import * as THREE from "three";
import { Ray, type World as RapierWorld } from "@dimforge/rapier3d-compat";
import { Character, CharacterRef } from "@/core/traits/CharacterRef";
import { Grenade, GrenadeRef } from "@/core/traits/GrenadeRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { pendingGrenadeExplosions } from "@/features/network/networkEventQueue";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { usePlayerDeathStore } from "@/features/player/death";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { isLocalPlayerSpawnProtected } from "@/features/spawn/stores/useSpawnProtectionStore";
import { useGrenadeFxStore } from "@/features/weapon/stores/useGrenadeFxStore";
import { useGrenadeStore } from "@/features/weapon/stores/useGrenadeStore";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { COLLISION_GROUPS } from "@/global/constants";

const GRENADE_LOS_RAY_GROUPS = (0x8000 << 16) | 0x0009;

const _explosionPosition = new THREE.Vector3();
const _playerPosition = new THREE.Vector3();
const _direction = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();

function getColliderRigidBodyHandle(collider: { parent?: () => { handle: number } | null }) {
  return collider.parent?.()?.handle ?? null;
}

function hasLineOfSightToLocalPlayer(grenade: Grenade, rapierWorld: RapierWorld, distance: number, localRigidBodyHandle: number) {
  _direction.subVectors(_playerPosition, _explosionPosition).normalize();
  _rayOrigin.copy(_explosionPosition).addScaledVector(_direction, 0.08);
  const hit = rapierWorld.castRay(
    new Ray(_rayOrigin, _direction),
    Math.max(0, distance - 0.08),
    true,
    undefined,
    GRENADE_LOS_RAY_GROUPS,
    undefined,
    grenade.rigidBody,
  );
  if (!hit) return true;
  return getColliderRigidBodyHandle(hit.collider) === localRigidBodyHandle;
}

function applyLocalExplosionDamage(world: World, rapierWorld: RapierWorld, grenade: Grenade) {
  if (usePlayerDeathStore.getState().status === "dead" || isLocalPlayerSpawnProtected()) return;

  const localCharacters: Character[] = [];
  world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
    localCharacters.push(character);
  });
  const localCharacter = localCharacters[0];
  if (!localCharacter) return;

  const position = localCharacter.position;
  _playerPosition.set(position.x, position.y, position.z);
  const def = THROWABLE_DEFS[grenade.throwableId];
  const distance = _playerPosition.distanceTo(_explosionPosition);
  if (distance > def.explosionRadius) return;
  if (!hasLineOfSightToLocalPlayer(grenade, rapierWorld, distance, localCharacter.rigidBody.handle)) return;

  const ratio = THREE.MathUtils.clamp(distance / def.explosionRadius, 0, 1);
  const damage = THREE.MathUtils.lerp(def.maxDamage, def.minDamage, ratio);
  const nextHealth = usePlayerStatsStore.getState().applyDamage(damage);
  if (nextHealth <= 0) usePlayerDeathStore.getState().triggerDeath("combat");
}

function explodeGrenade(world: World, rapierWorld: RapierWorld, grenade: Grenade, shouldSync: boolean) {
  if (grenade.exploded) return;
  grenade.exploded = true;

  const translation = grenade.rigidBody.translation();
  _explosionPosition.set(translation.x, translation.y, translation.z);
  const payloadPosition = { x: _explosionPosition.x, y: _explosionPosition.y, z: _explosionPosition.z };

  useGrenadeFxStore.getState().addExplosion(payloadPosition);
  applyLocalExplosionDamage(world, rapierWorld, grenade);

  if (shouldSync) {
    useNetworkStore.getState().syncGrenadeExplode?.({
      grenadeId: grenade.grenadeId,
      ownerPeerId: grenade.ownerPeerId,
      position: payloadPosition,
      explodedAt: Date.now(),
    });
  }

  useGrenadeStore.getState().removeGrenade(grenade.grenadeId);
}

function consumeRemoteExplosions(world: World, rapierWorld: RapierWorld) {
  if (pendingGrenadeExplosions.length === 0) return;
  const payloads = pendingGrenadeExplosions.splice(0);

  payloads.forEach((payload) => {
    let matched = false;
    world.query(GrenadeRef).updateEach(([grenade]) => {
      if (matched || grenade.grenadeId !== payload.grenadeId) return;
      matched = true;
      explodeGrenade(world, rapierWorld, grenade, false);
    });

    if (!matched) {
      useGrenadeStore.getState().removeGrenade(payload.grenadeId);
      useGrenadeFxStore.getState().addExplosion(payload.position);
    }
  });
}

export function updateGrenadeSystem(world: World, rapierWorld: RapierWorld) {
  const now = performance.now();
  consumeRemoteExplosions(world, rapierWorld);

  world.query(GrenadeRef).updateEach(([grenade]) => {
    if (grenade.exploded) return;

    const position = grenade.rigidBody.translation();
    const rotation = grenade.rigidBody.rotation();
    grenade.targetPosition.set(position.x, position.y, position.z);
    grenade.targetRotation.set(rotation.x, rotation.y, rotation.z, rotation.w);

    if (!grenade.ownerCollisionRestored && now >= grenade.ignoreOwnerUntil) {
      grenade.collider.setCollisionGroups(COLLISION_GROUPS.GRENADE);
      grenade.ownerCollisionRestored = true;
    }

    if (now - grenade.spawnedAt >= grenade.remainingFuseMs) {
      explodeGrenade(world, rapierWorld, grenade, !grenade.isRemote);
    }
  });
}

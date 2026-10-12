import type { World } from "koota";
import * as THREE from "three";
import { Grenade, GrenadeRef } from "@/core/traits/GrenadeRef";
import { pendingGrenadeExplosions } from "@/features/network/networkEventQueue";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { useGrenadeFxStore } from "@/features/weapon/stores/useGrenadeFxStore";
import { useGrenadeStore } from "@/features/weapon/stores/useGrenadeStore";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { COLLISION_GROUPS } from "@/global/constants";

const _explosionPosition = new THREE.Vector3();

// 폭발 피해(적, 다른 플레이어, 던진 본인)는 서버가 판정해 체력 스냅샷으로 내려준다. 여기서는 터뜨리고 알리기만 한다.
function explodeGrenade(grenade: Grenade, shouldSync: boolean) {
  if (grenade.exploded) return;
  grenade.exploded = true;

  const translation = grenade.rigidBody.translation();
  _explosionPosition.set(translation.x, translation.y, translation.z);
  const payloadPosition = { x: _explosionPosition.x, y: _explosionPosition.y, z: _explosionPosition.z };

  // 내 수류탄은 강화된 폭발 반경만큼 크게 보인다. 남의 수류탄은 강화 정도를 알 수 없어 기본 크기다.
  const blastScale = grenade.isRemote ? 1
    : useProgressionStore.getState().snapshot.stats.grenadeRadius / THROWABLE_DEFS[grenade.throwableId].explosionRadius;
  useGrenadeFxStore.getState().addExplosion(payloadPosition, blastScale);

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

function consumeRemoteExplosions(world: World) {
  if (pendingGrenadeExplosions.length === 0) return;
  const payloads = pendingGrenadeExplosions.splice(0);

  payloads.forEach((payload) => {
    let matched = false;
    world.query(GrenadeRef).updateEach(([grenade]) => {
      if (matched || grenade.grenadeId !== payload.grenadeId) return;
      matched = true;
      explodeGrenade(grenade, false);
    });

    if (!matched) {
      useGrenadeStore.getState().removeGrenade(payload.grenadeId);
      useGrenadeFxStore.getState().addExplosion(payload.position);
    }
  });
}

export function updateGrenadeSystem(world: World) {
  const now = performance.now();
  consumeRemoteExplosions(world);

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
      explodeGrenade(grenade, !grenade.isRemote);
    }
  });
}

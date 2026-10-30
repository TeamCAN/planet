import type { World } from "koota";
import * as THREE from "three";
import { Grenade, GrenadeRef } from "@/core/traits/GrenadeRef";
import { pendingGrenadeExplosions } from "@/features/network/networkEventQueue";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { useGrenadeFxStore } from "@/features/effects/explosion/useGrenadeFxStore";
import { useGrenadeStore } from "@/features/weapon/stores/useGrenadeStore";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { COLLISION_GROUPS } from "@/global/constants";
import type { GrenadeExplodePayload } from '@/features/network/types';

const _explosionPosition = new THREE.Vector3();

// 폭발 피해(적, 다른 플레이어, 던진 본인)는 서버가 판정해 체력 스냅샷으로 내려준다. 여기서는 터뜨리고 알리기만 한다.
function explodeGrenade(grenade: Grenade, shouldSync: boolean, remoteExplosion?: GrenadeExplodePayload) {
  if (grenade.exploded) return;
  grenade.exploded = true;

  // Remote physics may diverge: draw at the position reported by the thrower.
  const translation = remoteExplosion?.position ?? grenade.rigidBody.translation();
  _explosionPosition.set(translation.x, translation.y, translation.z);
  const payloadPosition = { x: _explosionPosition.x, y: _explosionPosition.y, z: _explosionPosition.z };

  const baseRadius = THROWABLE_DEFS[grenade.throwableId].explosionRadius;
  const radius = grenade.isRemote ? remoteExplosion?.explosionRadius ?? baseRadius
    : useProgressionStore.getState().snapshot.stats.grenadeRadius;
  const blastScale = radius / baseRadius;
  useGrenadeFxStore.getState().addExplosion(payloadPosition, blastScale);

  if (shouldSync) {
    useNetworkStore.getState().syncGrenadeExplode?.({
      grenadeId: grenade.grenadeId,
      ownerPeerId: grenade.ownerPeerId,
      position: payloadPosition,
      explodedAt: Date.now(),
      explosionRadius: radius,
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
      explodeGrenade(grenade, false, payload);
    });

    if (!matched) {
      useGrenadeStore.getState().removeGrenade(payload.grenadeId);
      useGrenadeFxStore.getState().addExplosion(payload.position,
        (payload.explosionRadius ?? THROWABLE_DEFS.FRAG_GRENADE.explosionRadius) / THROWABLE_DEFS.FRAG_GRENADE.explosionRadius);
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

    // Only the owner detonates on the fuse. Remote copies wait for grenadeExplode
    // so a late packet cannot create a second, differently-sized explosion.
    if (!grenade.isRemote && now - grenade.spawnedAt >= grenade.remainingFuseMs) {
      explodeGrenade(grenade, true);
    }
  });
}

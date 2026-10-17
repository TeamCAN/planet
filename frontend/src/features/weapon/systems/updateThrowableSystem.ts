import type { World } from "koota";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { canPerformNetworkActivity, useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useGrenadeStore } from "@/features/weapon/stores/useGrenadeStore";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { computeGrenadeThrowKinematics } from "@/features/weapon/utils/computeGrenadeThrowKinematics";

const GRENADE_ID_PREFIX = Date.now().toString(36);
const _spawnPosition = new THREE.Vector3();
const _velocity = new THREE.Vector3();
const _throwKinematics = { position: _spawnPosition, velocity: _velocity };

export function updateThrowableSystem(world: World) {
  if (!canPerformNetworkActivity()) {
    world.query(ThrowableRef).updateEach(([throwable]) => { throwable.isCooking = false; throwable.cookStartedAt = 0; });
    return;
  }
  const now = performance.now();

  world.query(IsPlayer, CharacterRef, ThrowableRef).updateEach(([, character, throwable]) => {
    const def = THROWABLE_DEFS[throwable.currentThrowableId];

    if (throwable.throwPressedThisFrame) {
      if (throwable.carryCount > 0) {
        throwable.isCooking = true;
        throwable.cookStartedAt = now;
      } else {
        throwable.isCooking = false;
        throwable.cookStartedAt = 0;
      }
    }

    if (!throwable.isCooking) return;

    const cookedMs = now - throwable.cookStartedAt;
    const shouldThrow = throwable.throwReleasedThisFrame || cookedMs >= def.cookMaxMs;
    if (!shouldThrow) return;

    if (throwable.carryCount <= 0) {
      throwable.isCooking = false;
      throwable.cookStartedAt = 0;
      return;
    }

    computeGrenadeThrowKinematics(character, def, _throwKinematics);

    throwable.throwSequence += 1;
    throwable.carryCount -= 1;
    throwable.isCooking = false;
    throwable.cookStartedAt = 0;

    const cookedFuseMs = cookedMs < def.tapThresholdMs ? 0 : Math.min(cookedMs, def.cookMaxMs);
    const remainingFuseMs = Math.max(0, def.fuseTimeMs - cookedFuseMs);
    const ownerPeerId = useNetworkStore.getState().playerId || "local";
    // throwSequence는 리스폰하면 1부터 다시 세므로, 접두사를 붙여 이전 생의 수류탄과 id가 겹치지 않게 한다.
    const grenadeId = `${ownerPeerId}:${GRENADE_ID_PREFIX}:${throwable.throwSequence}`;
    const request = {
      grenadeId,
      ownerPeerId,
      throwableId: throwable.currentThrowableId,
      position: { x: _spawnPosition.x, y: _spawnPosition.y, z: _spawnPosition.z },
      velocity: { x: _velocity.x, y: _velocity.y, z: _velocity.z },
      remainingFuseMs,
      spawnedAt: now,
      isRemote: false,
    };

    useGrenadeStore.getState().addGrenade(request);
    useNetworkStore.getState().syncGrenadeThrow?.({
      grenadeId,
      ownerPeerId,
      throwableId: throwable.currentThrowableId,
      position: request.position,
      velocity: request.velocity,
      remainingFuseMs,
      firedAt: Date.now(),
    });
  });
}

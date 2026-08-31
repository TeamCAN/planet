import type { World } from "koota";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { playerSettings } from "@/features/player/constants";
import { useGrenadeStore } from "@/features/weapon/stores/useGrenadeStore";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";

const _cameraForward = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _spawnPosition = new THREE.Vector3();
const _velocity = new THREE.Vector3();

export function updateThrowableSystem(world: World, camera: THREE.Camera) {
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

    _up.copy(character.up).normalize();
    camera.getWorldDirection(_cameraForward).normalize();
    _forward.copy(_cameraForward).projectOnPlane(_up);
    if (_forward.lengthSq() < 0.000001) _forward.copy(character.planarForward);
    _forward.normalize();
    _right.crossVectors(_forward, _up).normalize();

    const offset = playerSettings.throwableMuzzleOffset;
    _spawnPosition.copy(character.visualPosition)
      .addScaledVector(_right, offset.x)
      .addScaledVector(_up, offset.y)
      .addScaledVector(_forward, offset.z + def.radius + 0.55);
    _velocity.copy(_forward)
      .multiplyScalar(def.throwSpeed)
      .addScaledVector(_up, Math.tan(def.throwUpAngle) * def.throwSpeed);

    throwable.throwSequence += 1;
    throwable.carryCount -= 1;
    throwable.isCooking = false;
    throwable.cookStartedAt = 0;

    const cookedFuseMs = cookedMs < def.tapThresholdMs ? 0 : Math.min(cookedMs, def.cookMaxMs);
    const remainingFuseMs = Math.max(0, def.fuseTimeMs - cookedFuseMs);
    const ownerPeerId = useNetworkStore.getState().playerId || "local";
    const grenadeId = `${ownerPeerId}:${throwable.throwSequence}`;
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

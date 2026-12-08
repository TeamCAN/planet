import type { World } from 'koota';
import { QueryFilterFlags } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { resetBasicCameraState } from '@/core/systems/updateBasicCameraPosition';
import { resetTpsPlayerMovementState } from '@/core/systems/updateTpsPlayerMovement';
import { resetSnowPlayerMovementState } from '@/core/systems/updateSnowPlayerMovement';
import { useRemotePlayerStore } from '../stores/useRemotePlayerStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { usePlayerDeathStore } from '../death/stores/usePlayerDeathStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';

export function teleportToPlayer(world: World, targetId: string): string {
  const network = useNetworkStore.getState();
  if (!network.roomId || network.connectionState !== 'connected' || network.initialSyncRoomId !== network.roomId
    || network.pendingLocalRecovery || network.pendingKnockback) return '세션 연결이 준비되지 않았습니다';
  const scene = useSceneStore.getState().currentScene;
  if (!['PLANET', 'EMBER_PLANET'].includes(scene) || usePlayerDeathStore.getState().status !== 'alive'
    || useLoadingStore.getState().playerSpawnStatus !== 'ready') return '행성에서 생존 중일 때만 이동할 수 있습니다';
  const remote = useRemotePlayerStore.getState();
  const target = remote.remotePlayers[targetId];
  if (!targetId || targetId === network.playerId || !target || target.scene !== scene
    || remote.remoteHealth[targetId]?.hp === 0) return '대상 플레이어가 없거나 이동할 수 없는 상태입니다';
  if (![...Object.values(target.position), ...Object.values(target.rotation)].every(Number.isFinite)) return '대상 위치가 올바르지 않습니다';
  const origin = new THREE.Vector3().copy(target.position);
  const up = origin.clone().normalize();
  if (up.lengthSq() < .5) return '대상 위치가 올바르지 않습니다';
  const rotation = new THREE.Quaternion().copy(target.rotation).normalize();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation).projectOnPlane(up).normalize();
  if (right.lengthSq() < .5) right.set(0, 0, 1).cross(up).normalize();
  const forward = new THREE.Vector3().crossVectors(up, right).normalize();
  let result = '플레이어 컨트롤러가 준비되지 않았습니다';
  world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
    result = '대상 주변에 이동할 빈 공간이 없습니다';
    const offset = new THREE.Vector3().copy(controller.characterCollider.translationWrtParent() ?? { x: 0, y: 0, z: 0 }).applyQuaternion(rotation);
    const localRotation = controller.characterCollider.rotationWrtParent();
    const shapeRotation = localRotation ? rotation.clone().multiply(new THREE.Quaternion().copy(localRotation)) : rotation;
    for (const lift of [.35, 1, 2]) for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const position = origin.clone().addScaledVector(right, Math.cos(angle) * 3)
        .addScaledVector(forward, Math.sin(angle) * 3).addScaledVector(up, lift);
      const blocked = controller.world.intersectionWithShape(position.clone().add(offset), shapeRotation,
        controller.characterCollider.shape, QueryFilterFlags.EXCLUDE_SENSORS,
        controller.characterCollider.collisionGroups(), controller.characterCollider, controller.rigidBody);
      if (blocked) continue;
      controller.rigidBody.setTranslation(position, true);
      controller.rigidBody.setNextKinematicTranslation(position);
      controller.rigidBody.setRotation(rotation, true);
      controller.rigidBody.setNextKinematicRotation(rotation);
      controller.targetTranslation = { x: position.x, y: position.y, z: position.z };
      controller.targetRotation = rotation.clone();
      controller.verticalVelocity = 0;
      controller.knockbackVelocity.set(0, 0, 0);
      controller.currentUp.copy(up); controller.oldUp.copy(up);
      controller.characterController.setUp(up);
      controller.planarForward.set(0, 0, -1).applyQuaternion(rotation).projectOnPlane(up).normalize();
      controller.aimForward.copy(controller.planarForward);
      controller.world.propagateModifiedBodyPositionsToColliders();
      resetTpsPlayerMovementState(); resetSnowPlayerMovementState(); resetBasicCameraState();
      network.syncTransform?.(controller.targetTranslation, rotation, controller.isProne);
      result = '대상 플레이어 옆으로 이동했습니다';
      return;
    }
  });
  return result;
}

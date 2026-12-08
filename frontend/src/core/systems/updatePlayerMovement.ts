import { isColliderWorldReady } from '@/global/utils/colliderReadiness';
import type { World } from "koota";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { updateDefaultPlayerMovement } from "@/core/systems/updateDefaultPlayerMovement";
import { cancelSnowDashForStun, updateSnowPlayerMovement } from "@/core/systems/updateSnowPlayerMovement";
import { updateTpsPlayerMovement } from "@/core/systems/updateTpsPlayerMovement";
import { useLoadingStore } from "@/features/ui/stores/useLoadingStore";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import * as THREE from "three";
import type { World as RapierWorld } from "@dimforge/rapier3d-compat";
import { isPlayerStunned } from "@/features/player/playerStun";
import { canPerformNetworkActivity, useNetworkStore } from "@/features/network/stores/useNetworkStore";

const _frozenForward = new THREE.Vector3();
const _frozenZero = new THREE.Vector3();
const _frozenRotationMatrix = new THREE.Matrix4();
const _frozenRotation = new THREE.Quaternion();
const _noInputMovement = new THREE.Vector3();
const _stunnedRotation = new THREE.Quaternion();
const _knockbackMovement = new THREE.Vector3();
const KNOCKBACK_MOVE_SPEED = 25;

// Dispatches player movement to the scene-appropriate system: skip entirely while
// the debug camera is active (no player control), otherwise pick snow/planet vs default movement.
export const updatePlayerMovement = (world: World, rapierWorld: RapierWorld, delta: number) => {
  if (!isColliderWorldReady(rapierWorld)) return;
  const pendingKnockback = useNetworkStore.getState().pendingKnockback;
  if (pendingKnockback) {
    cancelSnowDashForStun();
    world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
      const position = controller.position;
      _knockbackMovement.set(
        pendingKnockback.position.x - position.x,
        pendingKnockback.position.y - position.y,
        pendingKnockback.position.z - position.z,
      ).projectOnPlane(controller.up);
      _knockbackMovement.clampLength(0, KNOCKBACK_MOVE_SPEED * delta);
      const rotation = controller.rigidBody.rotation();
      _stunnedRotation.set(rotation.x, rotation.y, rotation.z, rotation.w);
      controller.move(_knockbackMovement, delta, _stunnedRotation);
    });
    return;
  }
  if (!canPerformNetworkActivity()) {
    cancelSnowDashForStun();
    world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => controller.holdPosition());
    return;
  }
  if (isPlayerStunned(useNetworkStore.getState().playerId)) {
    cancelSnowDashForStun();
    world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
      const rotation = controller.characterRigidBody.rotation();
      _stunnedRotation.set(rotation.x, rotation.y, rotation.z, rotation.w);
      controller.move(_noInputMovement, delta, _stunnedRotation);
    });
    return;
  }
  if (useLoadingStore.getState().isPlayerPhysicsFrozen) {
    updateFrozenPlayerRotation(world, delta);
    return;
  }

  const { isDebugCamera } = useCameraStore.getState();
  if (isDebugCamera) return;

  const { currentScene } = useSceneStore.getState();

  if (currentScene === "SNOW" || currentScene === "PLANET") {
    updateSnowPlayerMovement(world, rapierWorld, delta);
  } else if (currentScene === "EMBER_PLANET") {
    updateTpsPlayerMovement(world, delta);
  } else {
    updateDefaultPlayerMovement(world, delta);
  }
};

function updateFrozenPlayerRotation(world: World, delta: number) {
  const inputs = useCharacterInputStore.getState();
  const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);

  world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
    // freeze 중에도 현재 spawn 지점의 로컬 up 축을 기준으로 회전
    controller.planarForward
      .applyAxisAngle(controller.up, turnInput * playerSettings.turnSpeed * delta)
      .projectOnPlane(controller.up)
      .normalize();
    _frozenForward.copy(controller.planarForward);
    _frozenRotationMatrix.lookAt(_frozenForward, _frozenZero, controller.up);
    _frozenRotation.setFromRotationMatrix(_frozenRotationMatrix);
    controller.holdPosition(_frozenRotation);
  });
}

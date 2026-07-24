import type { World } from "koota";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { updateDefaultPlayerMovement } from "@/core/systems/updateDefaultPlayerMovement";
import { updateSnowPlayerMovement } from "@/core/systems/updateSnowPlayerMovement";
import { useLoadingStore } from "@/features/ui/stores/useLoadingStore";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import * as THREE from "three";

const _frozenForward = new THREE.Vector3();
const _frozenZero = new THREE.Vector3();
const _frozenEuler = new THREE.Euler();
const _frozenRotationMatrix = new THREE.Matrix4();
const _frozenRotation = new THREE.Quaternion();

// Dispatches player movement to the scene-appropriate system: skip entirely while
// the debug camera is active (no player control), otherwise pick snow/planet vs default movement.
export const updatePlayerMovement = (world: World, delta: number) => {
  if (useLoadingStore.getState().isPlayerPhysicsFrozen) {
    updateFrozenPlayerRotation(world, delta);
    return;
  }

  const { isDebugCamera } = useCameraStore.getState();
  if (isDebugCamera) return;

  const { currentScene } = useSceneStore.getState();

  if (currentScene === "SNOW" || currentScene === "PLANET") {
    updateSnowPlayerMovement(world, delta);
  } else {
    updateDefaultPlayerMovement(world, delta);
  }
};

function updateFrozenPlayerRotation(world: World, delta: number) {
  const inputs = useCharacterInputStore.getState();
  const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);

  world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
    controller.steeringYaw += turnInput * playerSettings.turnSpeed * delta;
    _frozenEuler.set(0, controller.steeringYaw, 0, 'YXZ');
    _frozenForward.set(0, 0, -1)
      .applyEuler(_frozenEuler)
      .projectOnPlane(controller.up)
      .normalize();
    _frozenRotationMatrix.lookAt(_frozenForward, _frozenZero, controller.up);
    _frozenRotation.setFromRotationMatrix(_frozenRotationMatrix);
    controller.holdPosition(_frozenRotation);
  });
}

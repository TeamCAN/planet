import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

const _moveVec = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();

export const updatePlayerMovement = (world: World, delta: number) => {
  const { isDebugCamera } = useCameraStore.getState();
  if (isDebugCamera) return;

  const inputs = useCharacterInputStore.getState();

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {

    const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);
    const moveInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);

    // 1. Parallel Transport of Planar Forward due to planet surface movement
    _targetQuat.setFromUnitVectors(ctrl.oldUp, ctrl.up);
    ctrl.planarForward.applyQuaternion(_targetQuat).normalize();
    ctrl.oldUp.copy(ctrl.up);

    // 2. Apply Yaw Input
    if (turnInput !== 0) {
      ctrl.planarForward.applyAxisAngle(ctrl.up, turnInput * playerSettings.turnSpeed * delta).normalize();
    }

    // 3. Calculate Movement
    _moveVec.set(0, 0, 0);
    if (moveInput > 0) _moveVec.add(ctrl.planarForward);
    if (moveInput < 0) _moveVec.sub(ctrl.planarForward);
    
    if (_moveVec.lengthSq() > 0.001) {
      _moveVec.normalize();
    }

    const targetVelocity = _moveVec.multiplyScalar(Math.abs(moveInput) * playerSettings.movementSpeed * delta);

    // 4. Calculate Target Rotation
    // Use planarForward to look at
    if (ctrl.planarForward.lengthSq() > 0.001) {
      _rotationMatrix.lookAt(ctrl.planarForward, _zero, ctrl.up);
      _targetQuat.setFromRotationMatrix(_rotationMatrix);
    }

    ctrl.move(targetVelocity, delta, _targetQuat);
  });
};
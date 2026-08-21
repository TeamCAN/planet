import type { World } from "koota";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";

const _cameraForward = new THREE.Vector3();
const _cameraRight = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();

export const updateEmberPlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();
  const camera = useCameraStore.getState().basicCameraRef;

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    const forwardInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);
    const strafeInput = (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
    ctrl.tryToggleProne(inputs.prone);
    const isSprinting = inputs.sprint && forwardInput > 0 && !ctrl.isProne;

    if (camera) {
      camera.getWorldDirection(_cameraForward);
    } else {
      _cameraForward.copy(ctrl.planarForward);
    }

    _cameraForward.projectOnPlane(ctrl.up).normalize();
    if (_cameraForward.lengthSq() < 0.000001) {
      _cameraForward.copy(ctrl.planarForward).projectOnPlane(ctrl.up).normalize();
    }

    _cameraRight.crossVectors(_cameraForward, ctrl.up).normalize();
    _moveVec
      .copy(_cameraForward).multiplyScalar(forwardInput)
      .addScaledVector(_cameraRight, strafeInput);

    if (_moveVec.lengthSq() > 0.000001) {
      _moveVec.normalize();
      ctrl.planarForward.copy(_moveVec).projectOnPlane(ctrl.up).normalize();
      _forward.copy(ctrl.planarForward);
    } else {
      _forward.copy(ctrl.planarForward).projectOnPlane(ctrl.up).normalize();
    }

    if (_forward.lengthSq() < 0.000001) {
      _forward.copy(_cameraForward);
    }

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    const speed = playerSettings.movementSpeed
      * (isSprinting ? playerSettings.sprintMultiplier : 1)
      * (ctrl.isProne ? playerSettings.proneSpeedMultiplier : 1)
      * delta;
    ctrl.tryJump(inputs.up, playerSettings.jumpVelocity);
    ctrl.move(_moveVec.multiplyScalar(speed), delta, _targetQuat);
  });
};

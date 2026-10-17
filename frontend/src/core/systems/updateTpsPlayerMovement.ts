import type { World } from "koota";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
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
let _faceCameraUntil = 0;

export const updateTpsPlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();
  const camera = useCameraStore.getState().basicCameraRef;
  let isAiming = false;
  let triggerHeld = false;
  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    isAiming = weapon.isAiming;
    triggerHeld = weapon.triggerHeld;
  });
  // Hip fire also turns the body to the camera, so the carried weapon points where the shots go.
  const now = performance.now();
  if (triggerHeld) _faceCameraUntil = now + playerSettings.fireFacingHoldMs;
  const facesCamera = isAiming || now < _faceCameraUntil;

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    const forwardInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);
    const strafeInput = (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
    ctrl.tryToggleProne(inputs.prone);
    const isSprinting = inputs.boost && forwardInput > 0 && !ctrl.isProne && !isAiming;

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

    const isMoving = _moveVec.lengthSq() > 0.000001;
    if (isMoving) _moveVec.normalize();

    if (facesCamera) {
      // Aiming/firing locks the body to the camera heading, so WASD strafes/backpedals instead of turning.
      if (ctrl.planarForward.dot(_cameraForward) < -0.99) {
        ctrl.planarForward.copy(_cameraForward);
      } else {
        const turnAlpha = 1 - Math.exp(-delta * playerSettings.aimTurnLerpFactor);
        ctrl.planarForward.lerp(_cameraForward, turnAlpha).projectOnPlane(ctrl.up).normalize();
      }
    } else if (isMoving) {
      ctrl.planarForward.copy(_moveVec).projectOnPlane(ctrl.up).normalize();
    }
    _forward.copy(ctrl.planarForward).projectOnPlane(ctrl.up).normalize();

    if (_forward.lengthSq() < 0.000001) {
      _forward.copy(_cameraForward);
    }

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    const speed = playerSettings.movementSpeed
      * (isSprinting ? playerSettings.sprintMultiplier : 1)
      * (ctrl.isProne ? playerSettings.proneSpeedMultiplier : isAiming ? playerSettings.aimSpeedMultiplier : 1)
      * delta;
    ctrl.tryJump(inputs.up, playerSettings.jumpVelocity);
    ctrl.move(_moveVec.multiplyScalar(speed), delta, _targetQuat);
  });
};

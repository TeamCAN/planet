import { IsCamera } from "@/core/traits/IsCamera";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { CharacterRef, type Character } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { SnowballRef } from "@/core/traits/SnowballRef";
import * as Three from "three";
import { cameraSettings, debugCameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import type { World } from "koota";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { snowballSettings } from "@/features/snowball/constants";
import { COLLISION_GROUPS } from "@/global/constants";

const _localUp = new Three.Vector3(0, 1, 0);
const _oldUp = new Three.Vector3(0, 1, 0);
const _planarForward = new Three.Vector3(0, 0, -1);
const _transportQuat = new Three.Quaternion();
const _right = new Three.Vector3();
const _camForward = new Three.Vector3();
const _camUp = new Three.Vector3();
const _pitchQuat = new Three.Quaternion();
const _rotationMat = new Three.Matrix4();
const _combinedQuat = new Three.Quaternion();
const _camOffset = new Three.Vector3();
const _idealTarget = new Three.Vector3();
const _rayOrigin = new Three.Vector3();
const _lookAtPos = new Three.Vector3();
const _playerPos = new Three.Vector3();

export const resetBasicCameraState = () => {
  _localUp.set(0, 1, 0);
  _oldUp.set(0, 1, 0);
  _planarForward.set(0, 0, -1);
  _lookAtPos.set(0, 0, 0);
  const { absolutePitch, setAbsolutePitch } = useCameraStore.getState();
  if (absolutePitch !== 0) setAbsolutePitch(0);
};

export const updateBasicCameraPosition = (world: World, delta: number) => {
  let snowballRadius = snowballSettings.initialRadius;
  world.query(SnowballRef).updateEach(([snowball]) => {
    snowballRadius = snowball.radius;
  });

  let playerCtrl: Character | undefined;
  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    playerCtrl = ctrl as Character;
  });

  const activePlayer = playerCtrl;
  if (!activePlayer) {
    useCameraStore.getState().consumeMouseDelta();
    resetBasicCameraState();
    return;
  }

  _playerPos.copy(activePlayer.position);
  _oldUp.copy(_localUp);
  _localUp.copy(activePlayer.up);

  if (_localUp.lengthSq() < 0.000001) _localUp.set(0, 1, 0);

  if (_oldUp.dot(_localUp) < -0.999) {
    // `_oldUp` and `_localUp` are (nearly) antipodal — the rotation axis `setFromUnitVectors`
    // picks here is numerically ill-defined, and can transport `_planarForward` into an
    // arbitrarily mirrored direction (perceived as left/right controls suddenly reversing).
    // Falling back to a direct projection onto the new tangent plane is always well-defined.
    _planarForward.projectOnPlane(_localUp).normalize();
    if (_planarForward.lengthSq() < 1e-6) {
      _planarForward.set(1, 0, 0).projectOnPlane(_localUp).normalize();
    }
  } else {
    _transportQuat.setFromUnitVectors(_oldUp, _localUp);
    _planarForward.applyQuaternion(_transportQuat).normalize();
  }

  const { consumeMouseDelta, absolutePitch, setAbsolutePitch } = useCameraStore.getState();
  const { dx, dy } = consumeMouseDelta();

  const yawDelta = -dx * debugCameraSettings.mouseSensitivity;
  const pitchDelta = -dy * debugCameraSettings.mouseSensitivity;

  if (yawDelta !== 0) {
    _planarForward.applyAxisAngle(_localUp, yawDelta).normalize();
  }

  let newAbsolutePitch = absolutePitch + pitchDelta;
  const maxPitch = Math.PI / 2 - 0.01;

  if (newAbsolutePitch > maxPitch) {
    newAbsolutePitch = maxPitch;
  } else if (newAbsolutePitch < -maxPitch) {
    newAbsolutePitch = -maxPitch;
  }

  if (pitchDelta !== 0) {
    setAbsolutePitch(newAbsolutePitch);
  }

  _right.crossVectors(_planarForward, _localUp).normalize();
  _pitchQuat.setFromAxisAngle(_right, newAbsolutePitch);
  _camForward.copy(_planarForward).applyQuaternion(_pitchQuat).normalize();
  _camUp.crossVectors(_right, _camForward).normalize();

  _rotationMat.makeBasis(_right, _camUp, _camForward.clone().negate());
  _combinedQuat.setFromRotationMatrix(_rotationMat);

  _rayOrigin.copy(_playerPos).add(_localUp.clone().multiplyScalar(cameraSettings.yOffset));
  const dynamicDistance = cameraSettings.initialDistance + (snowballRadius * cameraSettings.radiusDistanceMultiplier);

  _camOffset.set(0, 0, dynamicDistance).applyQuaternion(_combinedQuat);
  _idealTarget.copy(_rayOrigin).add(_camOffset);

  world.query(IsCamera, ThreeRef).updateEach(([, camera]) => {
      const cam = camera as Three.PerspectiveCamera;

      const finalTarget = PhysicsService.clampDistanceByObstacles(
        activePlayer.world,
        _rayOrigin,
        _idealTarget,
        activePlayer.rigidBody,
        COLLISION_GROUPS.GROUND_RAY_FILTER
      );

      const smoothAlpha = 1 - Math.exp(-delta * cameraSettings.lerpFactorMultiplier);

      if (cam.up.lengthSq() < 0.001 || cam.up.dot(_localUp) < -0.99) {
        cam.up.copy(_localUp);
      } else {
        cam.up.lerp(_localUp, smoothAlpha).normalize();
      }

      cam.position.copy(finalTarget);
      _lookAtPos.copy(_rayOrigin);
      cam.lookAt(_lookAtPos);
  });
};

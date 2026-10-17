import { IsCamera } from "@/core/traits/IsCamera";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { CharacterRef, type Character } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { WeaponRef } from "@/core/traits/WeaponRef";
import * as Three from "three";
import { cameraSettings } from "@/features/camera/constants";
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import { mouseLook } from '@/features/camera/mouseLook';
import { getHeldWeaponAimFov } from '@/features/weapon/heldWeaponAim';
import type { World } from "koota";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { snowballSettings } from "@/features/snowball/constants";
import { COLLISION_GROUPS } from "@/global/constants";
import { dashSpeedLinesUniforms } from "@/features/graphic/postprocessing/DashSpeedLinesEffect";
import {
  consumeCameraMouseDelta,
  consumeCameraRecoil,
  consumeCameraShake,
  consumeFovPunch,
  getAimBlend,
  getCameraAbsolutePitch,
  resetCameraInput,
  setCameraAbsolutePitch,
  updateAimBlend,
} from "@/features/camera/cameraInputBuffer";
import { planetSettings } from "@/features/planet/constants";
import { readLandingHeading } from "@/features/camera/landingView";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
type BasicCameraMode = "default" | "snow" | "tps";

// Reused scratch vectors/quaternions to avoid per-frame allocations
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
const _playerPos = new Three.Vector3();
const _negCamForward = new Three.Vector3();
const _cameraYOffset = new Three.Vector3();
const _shoulderOffset = new Three.Vector3();
const _lookAtPos = new Three.Vector3();
const _waterCollisionFallback = new Three.Vector3();
const _shakeOffset = new Three.Vector3();
const _handoffStartPosition = new Three.Vector3();
const _handoffStartQuaternion = new Three.Quaternion();
const _handoffTargetQuaternion = new Three.Quaternion();
const _handoffLookAtMatrix = new Three.Matrix4();
const _followPos = new Three.Vector3();
let _followPosReady = false;
let _dashDistanceOffset = 0;
let _hitShakeIntensity = 0;
let _wasCollidingForShake = false;
let _cameraHandoffStartedAt = -1;
let _cameraHandoffDuration = 0;
let _cameraHandoffCaptured = false;

const MIN_CAMERA_WATER_RADIUS =
  planetSettings.radius +
  planetSettings.seaLevel +
  cameraSettings.waterSurfaceClearance;

export const clampCameraOutsideWater = (
  position: Three.Vector3,
  fallbackDirection: Three.Vector3,
) => {
  const radiusSq = position.lengthSq();
  const minRadiusSq = MIN_CAMERA_WATER_RADIUS * MIN_CAMERA_WATER_RADIUS;

  if (radiusSq >= minRadiusSq) return position;

  if (radiusSq > 0.000001) {
    return position.multiplyScalar(MIN_CAMERA_WATER_RADIUS / Math.sqrt(radiusSq));
  }

  return position
    .copy(_waterCollisionFallback.copy(fallbackDirection).normalize())
    .multiplyScalar(MIN_CAMERA_WATER_RADIUS);
};

// Resets the cached camera orientation state back to defaults (e.g. when the player is gone/respawns)
export const resetBasicCameraState = () => {
  _localUp.set(0, 1, 0);
  _oldUp.set(0, 1, 0);
  _planarForward.set(0, 0, -1);
  _lookAtPos.set(0, 0, 0);
  _followPosReady = false;
  _dashDistanceOffset = 0;
  _hitShakeIntensity = 0;
  _wasCollidingForShake = false;
  _cameraHandoffStartedAt = -1;
  _cameraHandoffCaptured = false;
  resetCameraInput();
};

/** Smoothly hands the authored landing camera to the live follow-camera solution. */
export const beginBasicCameraHandoff = (durationMs = 1200, camera?: Three.Camera | null) => {
  if (camera) {
    // Continue the landing view's heading/pitch instead of returning to the
    // follow camera's cached default orientation on the first gameplay tick.
    _localUp.copy(camera.up).normalize();
    _oldUp.copy(_localUp);
    const pitch = readLandingHeading(camera, _localUp, _planarForward);
    resetCameraInput();
    setCameraAbsolutePitch(pitch);
  }
  _cameraHandoffStartedAt = performance.now();
  _cameraHandoffDuration = Math.max(1, durationMs);
  _cameraHandoffCaptured = false;
};

// Third-person follow camera: orbits around the player based on mouse input,
// while keeping the camera "up" aligned to the player's local up (planet surface normal).
export const updateBasicCameraPosition = (world: World, delta: number) => {
  const { currentScene } = useSceneStore.getState();

  if (currentScene === "SNOW" || currentScene === "PLANET") {
    updateSnowBasicCameraPosition(world, delta);
  } else if (currentScene === "EMBER_PLANET") {
    updateTpsBasicCameraPosition(world, delta);
  } else {
    updateDefaultBasicCameraPosition(world, delta);
  }
};

export const updateDefaultBasicCameraPosition = (world: World, delta: number) => {
  updateSceneBasicCameraPosition(world, delta, "default");
};

export const updateSnowBasicCameraPosition = (world: World, delta: number) => {
  updateSceneBasicCameraPosition(world, delta, "snow");
};

export const updateTpsBasicCameraPosition = (world: World, delta: number) => {
  updateSceneBasicCameraPosition(world, delta, "tps");
};

const updateSceneBasicCameraPosition = (
  world: World,
  delta: number,
  mode: BasicCameraMode,
) => {
  let snowballRadius = snowballSettings.initialRadius;
  let isColliding = false;
  if (mode === "snow") {
    // Snowball radius affects the desired camera distance, so grow the offset as the ball grows.
    world.query(SnowballRef).updateEach(([snowball]) => {
      snowballRadius = snowball.radius;
      isColliding = snowball.isColliding;
    });
  }

  // 장애물/원격 플레이어(눈덩이 포함) 충돌 시작 순간에 카메라를 살짝 흔들어 충돌 임팩트를 체감시킨다.
  // (isColliding은 obstacle과 remote-player 충돌을 모두 아우르는 값이라 양쪽에 동일하게 적용된다)
  if (isColliding && !_wasCollidingForShake) {
    _hitShakeIntensity = cameraSettings.hitShakeIntensity;
  }
  _wasCollidingForShake = isColliding;
  _hitShakeIntensity = Three.MathUtils.damp(_hitShakeIntensity, 0, cameraSettings.hitShakeDecay, delta);

  let playerCtrl: Character | undefined;
  let isAiming = false;
  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    playerCtrl = ctrl as Character;
  });
  if (mode === "tps") {
    world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
      isAiming = weapon.isAiming;
    });
  }

  const activePlayer = playerCtrl;
  if (!activePlayer) {
    // No player entity yet, drop any pending mouse input and reset camera state
    consumeCameraMouseDelta();
    resetBasicCameraState();
    return;
  }

  _playerPos.copy(activePlayer.position);
  if (mode === "tps") {
    // Trail the player's translation slightly so strafing reads as camera motion; rotation stays 1:1 with the mouse.
    const snapDistanceSq = cameraSettings.tpsFollowSnapDistance * cameraSettings.tpsFollowSnapDistance;
    if (!_followPosReady || _followPos.distanceToSquared(_playerPos) > snapDistanceSq) {
      _followPos.copy(_playerPos);
    } else {
      _followPos.lerp(_playerPos, 1 - Math.exp(-delta * cameraSettings.tpsFollowLerpFactor));
    }
    _followPosReady = true;
    _playerPos.copy(_followPos);
  } else {
    _followPosReady = false;
  }
  _oldUp.copy(_localUp);
  _localUp.copy(activePlayer.up);

  if (_localUp.lengthSq() < 0.000001) _localUp.set(0, 1, 0);

  // Parallel-transport the forward vector as the player's local up changes (e.g. moving across a planet's surface)
  _transportQuat.setFromUnitVectors(_oldUp, _localUp);
  _planarForward.applyQuaternion(_transportQuat).normalize();

  const absolutePitch = getCameraAbsolutePitch();
  const { dx, dy } = consumeCameraMouseDelta();
  const recoil = consumeCameraRecoil(delta);
  const shake = mode === "tps" ? consumeCameraShake() : { x: 0, y: 0 };

  // 고배율 조준 중에는 화면이 확대된 만큼 시점 이동도 느려져야 조준이 가능하다.
  const zoomSensitivity = mode === "tps" ? Three.MathUtils.lerp(1, getHeldWeaponAimFov() / cameraSettings.aimFov, getAimBlend()) : 1;
  const mouse = mouseLook(dx * zoomSensitivity, dy * zoomSensitivity, useSettingsStore.getState().settings.controls);
  const yawDelta = mouse.yaw + recoil.yaw + shake.x;
  const pitchDelta = mouse.pitch + recoil.pitch + shake.y;

  if (yawDelta !== 0) {
    _planarForward.applyAxisAngle(_localUp, yawDelta).normalize();
  }

  // Clamp pitch so the camera can't flip past straight up/down
  let newAbsolutePitch = absolutePitch + pitchDelta;
  const maxPitch = Math.PI / 2 - 0.01;

  if (newAbsolutePitch > maxPitch) {
    newAbsolutePitch = maxPitch;
  } else if (newAbsolutePitch < -maxPitch) {
    newAbsolutePitch = -maxPitch;
  }

  if (pitchDelta !== 0) {
    setCameraAbsolutePitch(newAbsolutePitch);
  }

  // Build an orthogonal camera basis (right/up/forward) from the yawed forward and pitch angle
  _right.crossVectors(_planarForward, _localUp).normalize();
  _pitchQuat.setFromAxisAngle(_right, newAbsolutePitch);
  _camForward.copy(_planarForward).applyQuaternion(_pitchQuat).normalize();
  _camUp.crossVectors(_right, _camForward).normalize();

  _negCamForward.copy(_camForward).negate();
  _rotationMat.makeBasis(_right, _camUp, _negCamForward);
  _combinedQuat.setFromRotationMatrix(_rotationMat);
  const aimBlend = mode === "tps"
    ? updateAimBlend(isAiming, delta, cameraSettings.aimBlendLerpFactor)
    : updateAimBlend(false, delta, cameraSettings.aimBlendLerpFactor);

  // Compute the ideal camera position: scene-specific offsets layered onto the shared follow camera.
  const relaxedYOffset = activePlayer.isProne ? cameraSettings.proneYOffset : cameraSettings.yOffset;
  const aimedYOffset = activePlayer.isProne ? cameraSettings.proneAimYOffset : cameraSettings.aimYOffset;
  const targetYOffset = mode === "tps"
    ? Three.MathUtils.lerp(relaxedYOffset, aimedYOffset, aimBlend)
    : relaxedYOffset;
  _cameraYOffset.copy(_localUp).multiplyScalar(targetYOffset);
  _shoulderOffset.copy(_right).multiplyScalar(mode === "tps" ? cameraSettings.aimShoulderOffset * aimBlend : 0);
  _rayOrigin.copy(_playerPos).add(_cameraYOffset).add(_shoulderOffset);
  const dashDistanceStrength = Three.MathUtils.smoothstep(
    dashSpeedLinesUniforms.playerSpeed.value,
    cameraSettings.dashDistanceSpeedThreshold,
    cameraSettings.dashDistanceSpeedFullEffect,
  );
  _dashDistanceOffset = Three.MathUtils.damp(
    _dashDistanceOffset,
    dashDistanceStrength * cameraSettings.dashMaxDistanceOffset,
    cameraSettings.dashDistanceLerpFactor,
    delta,
  );
  const relaxedDistance = mode === "snow"
    ? cameraSettings.initialDistance + (snowballRadius * cameraSettings.radiusDistanceMultiplier)
    : cameraSettings.initialDistance;
  const baseDistance = mode === "tps"
    ? Three.MathUtils.lerp(relaxedDistance, cameraSettings.aimDistance, aimBlend)
    : relaxedDistance;
  const dynamicDistance = baseDistance + _dashDistanceOffset;

  _camOffset.set(0, 0, dynamicDistance).applyQuaternion(_combinedQuat);
  _idealTarget.copy(_rayOrigin).add(_camOffset);

  world.query(IsCamera, ThreeRef).updateEach(([, camera]) => {
      const cam = camera as Three.PerspectiveCamera;

      // Pull the camera closer if an obstacle is between it and the player, to avoid clipping through geometry
      const finalTarget = PhysicsService.clampDistanceByObstacles(
        activePlayer.world,
        _rayOrigin,
        _idealTarget,
        activePlayer.rigidBody,
        COLLISION_GROUPS.GROUND_RAY_FILTER
      );
      clampCameraOutsideWater(finalTarget, _localUp);

      const smoothAlpha = 1 - Math.exp(-delta * cameraSettings.lerpFactorMultiplier);

      if (_cameraHandoffStartedAt >= 0) {
        if (!_cameraHandoffCaptured) {
          _handoffStartPosition.copy(cam.position);
          _handoffStartQuaternion.copy(cam.quaternion);
          _cameraHandoffCaptured = true;
        }
        const rawHandoffProgress = Three.MathUtils.clamp(
          (performance.now() - _cameraHandoffStartedAt) / _cameraHandoffDuration,
          0,
          1,
        );
        const handoffProgress = rawHandoffProgress * rawHandoffProgress
          * (3 - 2 * rawHandoffProgress);
        _handoffLookAtMatrix.lookAt(finalTarget, _rayOrigin, _localUp);
        _handoffTargetQuaternion.setFromRotationMatrix(_handoffLookAtMatrix);
        cam.position.lerpVectors(_handoffStartPosition, finalTarget, handoffProgress);
        cam.quaternion.copy(_handoffStartQuaternion).slerp(
          _handoffTargetQuaternion,
          handoffProgress,
        );
        cam.up.lerp(_localUp, handoffProgress).normalize();
        if (rawHandoffProgress >= 1) _cameraHandoffStartedAt = -1;
        return;
      }

      // Snap the up vector instead of lerping when it's near-invalid or flipped, otherwise smooth it
      if (cam.up.lengthSq() < 0.001 || cam.up.dot(_localUp) < -0.99) {
        cam.up.copy(_localUp);
      } else {
        cam.up.lerp(_localUp, smoothAlpha).normalize();
      }

      cam.position.copy(finalTarget);

      // 카메라 위치에만 지터를 더해 살짝 흔들리게 하고, lookAt 대상(플레이어)은 그대로 둔다
      if (_hitShakeIntensity > 0.0005) {
        _shakeOffset.copy(_right).multiplyScalar((Math.random() * 2 - 1) * _hitShakeIntensity);
        _shakeOffset.addScaledVector(_camUp, (Math.random() * 2 - 1) * _hitShakeIntensity);
        cam.position.add(_shakeOffset);
      }

      _lookAtPos.copy(_rayOrigin);
      cam.lookAt(_lookAtPos);
      const fovPunch = mode === "tps" ? consumeFovPunch(delta) : 0;
      const targetFov = mode === "tps"
        ? Three.MathUtils.lerp(cameraSettings.defaultFov, getHeldWeaponAimFov(), aimBlend) + fovPunch
        : cameraSettings.defaultFov;
      if (Math.abs(cam.fov - targetFov) > 0.001) {
        cam.fov = Three.MathUtils.damp(cam.fov, targetFov, 16, delta);
        cam.updateProjectionMatrix();
      }
  });
};

import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { debugCameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import type { World } from "koota";
import { IsDebugCamera } from "@/core/traits/IsDebugCamera";
import {
  consumeCameraMouseDelta,
  getDebugCameraKeys,
  getCameraAbsolutePitch,
  setCameraAbsolutePitch,
} from "@/features/camera/cameraInputBuffer";

// Reused scratch vectors/quaternions to avoid per-frame allocations
const _localUp = new THREE.Vector3(0, 1, 0);
const _oldUp = new THREE.Vector3(0, 1, 0);
const _planarForward = new THREE.Vector3(0, 0, -1);
const _transportQuat = new THREE.Quaternion();

const _right = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _pitchQuat = new THREE.Quaternion();
const _moveDir = new THREE.Vector3();
const _rotationMat = new THREE.Matrix4();
const _currentPosDir = new THREE.Vector3();
const _negCamForward = new THREE.Vector3();

// removed global _initialized to prevent state contamination between mounts
// Free-fly debug camera: detects planet-hop teleports to reset its local frame,
// then applies mouse look and WASD+shift movement while preserving altitude.
export const updateDebugCameraPosition = (world: World, delta: number) => {
  world.query(IsDebugCamera, ThreeRef).updateEach(([, camera]) => {
    const cam = camera as THREE.PerspectiveCamera;
    const debugKeys = getDebugCameraKeys();
    const { debugCameraSpeed } = useCameraStore.getState();
    const absolutePitch = getCameraAbsolutePitch();

    // 0. 점프 감지: 카메라가 완전히 다른 행성/반구로 텔레포트(켜짐) 했는지 판단해 로컬축 강제 재초기화
    // 이전 로컬 업 벡터와 현재 카메라 위치의 방향이 확연히 다르다면(각도 차이가 크면) 강제 갱신
    _currentPosDir.copy(cam.position).normalize();
    if (_localUp.dot(_currentPosDir) < 0.99) {
      _localUp.copy(_currentPosDir);
      if (_localUp.lengthSq() < 0.000001) _localUp.set(0, 1, 0);

      _planarForward.set(0, 0, -1).applyQuaternion(cam.quaternion);
      _planarForward.addScaledVector(_localUp, -_planarForward.dot(_localUp));

      if (_planarForward.lengthSq() < 0.000001) {
        _planarForward.set(1, 0, 0).applyQuaternion(cam.quaternion);
        _planarForward.addScaledVector(_localUp, -_planarForward.dot(_localUp));
      }

      _planarForward.normalize();
    }

    const speed = debugKeys.shift
      ? debugCameraSpeed * debugCameraSettings.sprintMultiplier
      : debugCameraSpeed;

    // 1. Parallel Transport of Planar Forward due to camera surface movement
    _oldUp.copy(_localUp);
    _localUp.copy(cam.position).normalize();
    if (_localUp.lengthSq() < 0.000001) _localUp.set(0, 1, 0);

    _transportQuat.setFromUnitVectors(_oldUp, _localUp);
    _planarForward.applyQuaternion(_transportQuat).normalize();

    // 2. Consume Input Delta (dx, dy)
    const { dx, dy } = consumeCameraMouseDelta();
    const yawDelta = -dx * debugCameraSettings.mouseSensitivity;
    const pitchDelta = -dy * debugCameraSettings.mouseSensitivity;

    // 3. Apply Yaw Input
    if (yawDelta !== 0) {
      _planarForward.applyAxisAngle(_localUp, yawDelta).normalize();
    }

    // 4. Apply Pitch Input & Clamp Absolute Pitch
    let newAbsolutePitch = absolutePitch + pitchDelta;
    const maxPitch = Math.PI / 2 - 0.01;
    if (newAbsolutePitch > maxPitch) {
      newAbsolutePitch = maxPitch;
    } else if (newAbsolutePitch < -maxPitch) {
      newAbsolutePitch = -maxPitch;
    }

    // Update state if pitch changed
    if (pitchDelta !== 0) {
      setCameraAbsolutePitch(newAbsolutePitch);
    }

    // 5. Construct Orthogonal Basis (Gram-Schmidt implementation for Precision)
    // _right is purely tangent and perpendicular to forward.
    _right.crossVectors(_planarForward, _localUp).normalize();

    // Actual _camForward is _planarForward pitched up/down around _right
    _pitchQuat.setFromAxisAngle(_right, newAbsolutePitch);
    _camForward.copy(_planarForward).applyQuaternion(_pitchQuat).normalize();

    // _camUp is exactly orthogonal to _right and _camForward
    _camUp.crossVectors(_right, _camForward).normalize();

    // 6. Apply to Camera Matrix
    _negCamForward.copy(_camForward).negate();
    _rotationMat.makeBasis(_right, _camUp, _negCamForward);
    cam.quaternion.setFromRotationMatrix(_rotationMat);

    // 7. Apply Movement Limits (handling Vector Collinearity gracefully)
    _moveDir.set(0, 0, 0);
    if (debugKeys.forward) _moveDir.add(_planarForward);
    if (debugKeys.backward) _moveDir.sub(_planarForward);
    if (debugKeys.right) _moveDir.add(_right);
    if (debugKeys.left) _moveDir.sub(_right);
    if (debugKeys.up) _moveDir.add(_localUp);
    if (debugKeys.down) _moveDir.sub(_localUp);

    const radius = cam.position.length();
    const hasVertical = debugKeys.up || debugKeys.down;

    if (_moveDir.lengthSq() > 0.000001) {
      _moveDir.normalize();
      cam.position.addScaledVector(_moveDir, speed * delta);
    }

    // 8. Altitude Preservation (Resolving Longitudinal Convergence)
    // The old code's implementation of drift negation is perfect.
    if (!hasVertical && radius > 0.001) {
      const newLen = cam.position.length();
      if (newLen > 0.001) {
        cam.position.multiplyScalar(radius / newLen);
      }
    }
  });
};

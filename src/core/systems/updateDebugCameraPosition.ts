import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { debugCameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import type { World } from "koota";
import { IsDebugCamera } from "@/core/traits/IsDebugCamera";

const _globalY       = new THREE.Vector3(0, 1, 0);
const _localUp       = new THREE.Vector3();
const _localRight    = new THREE.Vector3();
const _surfaceQuat   = new THREE.Quaternion();
const _yawQuat       = new THREE.Quaternion();
const _pitchQuat     = new THREE.Quaternion();
const _camForward    = new THREE.Vector3();
const _planarForward = new THREE.Vector3();
const _right         = new THREE.Vector3();
const _moveDir       = new THREE.Vector3();

export const updateDebugCameraPosition = (world: World, delta: number) => {
  world.query(IsDebugCamera, ThreeRef).updateEach(([, camera]) => {
    const cam = camera as THREE.PerspectiveCamera;
    const { rotation, debugKeys } = useCameraStore.getState();

    const speed = debugKeys.shift
      ? debugCameraSettings.moveSpeed * debugCameraSettings.sprintMultiplier
      : debugCameraSettings.moveSpeed;

    // Step 1: Local Planet Up Vector
    // 행성 중심 → 카메라 방향 정규화 = 현재 위치의 수직 기준축(V_up)
    _localUp.copy(cam.position).normalize();
    if (_localUp.lengthSq() < 0.0001) _localUp.set(0, 1, 0);

    // Camera Orientation (yaw/pitch quaternion composition)
    _surfaceQuat.setFromUnitVectors(_globalY, _localUp);
    _yawQuat.setFromAxisAngle(_localUp, rotation.yaw);
    _localRight.set(1, 0, 0).applyQuaternion(_surfaceQuat).applyQuaternion(_yawQuat);
    _pitchQuat.setFromAxisAngle(_localRight, rotation.pitch);
    cam.quaternion.copy(_surfaceQuat);
    cam.quaternion.premultiply(_yawQuat);
    cam.quaternion.premultiply(_pitchQuat);
    cam.up.copy(_localUp);

    // Step 2: Camera Forward Vector (pitch 포함)
    _camForward.set(0, 0, -1).applyQuaternion(cam.quaternion);

    // Step 3: Project Forward onto Spherical Horizon
    // V_up 성분 제거 → 구 표면에 평행한 "planar forward"
    _planarForward.copy(_camForward);
    _planarForward.addScaledVector(_localUp, -_planarForward.dot(_localUp));

    // Step 4: Stable Right Vector
    // cross(planarForward, V_up) → forward 진행 방향에 수직이며 구면에 접하는 right
    _right.crossVectors(_planarForward, _localUp);

    // Step 5: Normalize Movement Basis
    // 극단적 시선각에서도 이동 속도 1.0 유지
    const pfLen = _planarForward.length();
    const rLen  = _right.length();
    if (pfLen > 0.001) _planarForward.divideScalar(pfLen);
    if (rLen  > 0.001) _right.divideScalar(rLen);

    // Step 6: Apply Input with Altitude Preservation
    const radius = cam.position.length();
    const hasVertical = debugKeys.up || debugKeys.down;

    _moveDir.set(0, 0, 0);
    if (debugKeys.forward)  _moveDir.add(_planarForward);
    if (debugKeys.backward) _moveDir.sub(_planarForward);
    if (debugKeys.right)    _moveDir.add(_right);
    if (debugKeys.left)     _moveDir.sub(_right);
    if (debugKeys.up)       _moveDir.add(_localUp);
    if (debugKeys.down)     _moveDir.sub(_localUp);

    if (_moveDir.length() > 0) {
      _moveDir.normalize();
      cam.position.addScaledVector(_moveDir, speed * delta);
    }

    // 수평 이동으로 인한 고도 드리프트 보정 — 행성 중심으로부터의 거리 재정규화
    if (!hasVertical && radius > 0.001) {
      const newLen = cam.position.length();
      if (newLen > 0.001) {
        cam.position.multiplyScalar(radius / newLen);
      }
    }
  });
};

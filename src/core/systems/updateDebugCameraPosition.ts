import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { debugCameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import type { World } from "koota";
import { IsDebugCamera } from "@/core/traits/IsDebugCamera";

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();

export const updateDebugCameraPosition = (world: World, delta: number) => {
  world.query(IsDebugCamera, ThreeRef).updateEach(([, camera]) => {
    const cam = camera as THREE.PerspectiveCamera;
    const { rotation, debugKeys } = useCameraStore.getState();

    const speed = debugKeys.shift 
      ? debugCameraSettings.moveSpeed * debugCameraSettings.sprintMultiplier 
      : debugCameraSettings.moveSpeed;

    const euler = new THREE.Euler(rotation.pitch, rotation.yaw, 0, "YXZ");
    cam.quaternion.setFromEuler(euler);

    _forward.set(0, 0, -1).applyQuaternion(cam.quaternion);
    _forward.y = 0;
    _forward.normalize();

    _right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    _right.y = 0;
    _right.normalize();

    _moveDir.set(0, 0, 0);

    if (debugKeys.forward) _moveDir.add(_forward);
    if (debugKeys.backward) _moveDir.sub(_forward);
    if (debugKeys.right) _moveDir.add(_right);
    if (debugKeys.left) _moveDir.sub(_right);
    if (debugKeys.up) _moveDir.y += 1;
    if (debugKeys.down) _moveDir.y -= 1;

    if (_moveDir.length() > 0) {
      _moveDir.normalize();
      cam.position.addScaledVector(_moveDir, speed * delta);
    }
  });
};

import { IsCamera } from "@/core/traits/IsCamera";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import * as Three from "three";
import { cameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import type { World } from "koota";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";

const _localUp = new Three.Vector3();
const _surfaceQuat = new Three.Quaternion();
const _inputQuat = new Three.Quaternion();
const _combinedQuat = new Three.Quaternion();
const _camOffset = new Three.Vector3();
const _idealTarget = new Three.Vector3();
const _rayOrigin = new Three.Vector3();
const _lookAtPos = new Three.Vector3();

export const updateCameraPosition = (world: World, delta: number) => {
  world.query(IsCamera, ThreeRef).updateEach(([, camera]) => {
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
      const cam = camera as Three.PerspectiveCamera;
      const playerPos = new Three.Vector3().copy(ctrl.position);

      _localUp.copy(ctrl.up);

      _surfaceQuat.setFromUnitVectors(new Three.Vector3(0, 1, 0), _localUp);

      // 사용자의 마우스 입력 (Yaw, Pitch) 회전
      const { rotation } = useCameraStore.getState();
      _inputQuat.setFromEuler(new Three.Euler(rotation.pitch, rotation.yaw, 0, "YXZ"));

      // 행성 표면 각도 위에 마우스 회전을 얹음
      _combinedQuat.multiplyQuaternions(_surfaceQuat, _inputQuat);

      _rayOrigin.copy(playerPos).add(_localUp.clone().multiplyScalar(cameraSettings.yOffset));
      const { radius } = useSnowballStore.getState();
      const dynamicDistance = cameraSettings.initialDistance + (radius * cameraSettings.radiusDistanceMultiplier); // 반지름에 비례하여 거리 증가

      _rayOrigin.copy(playerPos).add(_localUp.clone().multiplyScalar(cameraSettings.yOffset));
      _camOffset.set(0, 0, dynamicDistance).applyQuaternion(_combinedQuat);
      _idealTarget.copy(_rayOrigin).add(_camOffset);

      const finalTarget = PhysicsService.clampDistanceByObstacles(
        ctrl.world,
        _rayOrigin,
        _idealTarget,
        ctrl.rigidBody
      );

      // 카메라 Up 벡터 동기화
      cam.up.lerp(_localUp, delta * cameraSettings.lerpFactorMultiplier);

      cam.position.lerp(finalTarget, delta * cameraSettings.lerpFactorMultiplier);
      _lookAtPos.lerp(_rayOrigin, delta * cameraSettings.lerpFactorMultiplier);
      cam.lookAt(_lookAtPos);
    });
  });
};
import { IsCamera } from "@/core/traits/IsCamera";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import * as Three from "three";
import { cameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import type { World } from "koota";
import { PhysicsService } from "@/global/utils/PhysicsService";

const _offset = new Three.Vector3(0, 0, cameraSettings.initialDistance);
const _lookAtPos = new Three.Vector3();
const _rayOrigin = new Three.Vector3();
const _tempQuat = new Three.Quaternion();

export const updateCameraPosition = (world: World, delta: number) => {
  world.query(IsCamera, ThreeRef).updateEach(([, camera]) => {
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
      const cam = camera as Three.Camera;
      const playerPos = ctrl.position;
      
      const { rotation } = useCameraStore.getState();
      _tempQuat.setFromEuler(new Three.Euler(rotation.pitch, rotation.yaw, 0, "YXZ"));
      
      _rayOrigin.set(playerPos.x, playerPos.y + cameraSettings.yOffset, playerPos.z);

      const idealTarget = new Three.Vector3()
      .copy(_offset)
      .applyQuaternion(_tempQuat)
      .add(_rayOrigin);

      const finalTarget = PhysicsService.clampDistanceByObstacles(
        ctrl.world,
        _rayOrigin,
        idealTarget,
        ctrl.rigidBody
      );
      
      cam.position.lerp(finalTarget, delta * cameraSettings.lerpFactorMultiplier);
      
      _lookAtPos.lerp(_rayOrigin, delta * cameraSettings.lerpFactorMultiplier);
      cam.lookAt(_lookAtPos);
    });
  });
}
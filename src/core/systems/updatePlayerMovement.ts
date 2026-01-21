import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";

const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

export const updatePlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();
  const { rotation } = useCameraStore.getState();

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {

    _moveVec.set(0, 0, 0);
    if (inputs.forward) _moveVec.z -= 1;
    if (inputs.backward) _moveVec.z += 1;
    if (inputs.left) _moveVec.x -= 1;
    if (inputs.right) _moveVec.x += 1;
    _moveVec.normalize();

    _forward.set(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotation.yaw);
    _right.set(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotation.yaw);

    const targetVelocity = new THREE.Vector3()
      .addScaledVector(_forward, -_moveVec.z)
      .addScaledVector(_right, _moveVec.x)
      .multiplyScalar(playerSettings.movementSpeed * delta);

    ctrl.move(targetVelocity, delta);
  });
};
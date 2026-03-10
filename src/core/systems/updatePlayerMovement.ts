import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";

const _moveVec = new THREE.Vector3();
const _tempForward = new THREE.Vector3();
const _tempRight = new THREE.Vector3();
const _camGaze = new THREE.Vector3();
const _rotationEuler = new THREE.Euler();

export const updatePlayerMovement = (world: World, delta: number) => {
  const { isDebugCamera } = useCameraStore.getState();
  if (isDebugCamera) return;

  const inputs = useCharacterInputStore.getState();
  const { rotation } = useCameraStore.getState();

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {

    _rotationEuler.set(rotation.pitch, rotation.yaw, 0, 'YXZ');
    _camGaze.set(0, 0, -1).applyEuler(_rotationEuler); 

    _tempRight.crossVectors(_camGaze, ctrl.up).normalize();
    _tempForward.crossVectors(ctrl.up, _tempRight).normalize();

    _moveVec.set(0, 0, 0);
    if (inputs.forward) _moveVec.add(_tempForward);
    if (inputs.backward) _moveVec.sub(_tempForward);
    if (inputs.left) _moveVec.sub(_tempRight);
    if (inputs.right) _moveVec.add(_tempRight);

    if (_moveVec.length() > 0) {
      _moveVec.normalize();
    }

    const targetVelocity = _moveVec.multiplyScalar(playerSettings.movementSpeed * delta);

    ctrl.move(targetVelocity, delta);
  });
};
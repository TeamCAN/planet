import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";

const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();

export const updateDefaultPlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    // Car-like steering: A/D rotates the character's heading
    const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);
    const moveInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);

    if (turnInput !== 0) {
      ctrl.planarForward.applyAxisAngle(ctrl.up, turnInput * playerSettings.turnSpeed * delta).normalize();
    }

    // moveInput's sign (forward=+1/backward=-1) picks direction along the facing vector; the
    // character keeps facing forward even while moving backward, matching the previous behavior.
    const targetVelocity = _moveVec.copy(ctrl.planarForward).multiplyScalar(moveInput * playerSettings.movementSpeed * delta);

    _forward.copy(ctrl.planarForward).projectOnPlane(ctrl.up).normalize();
    if (_forward.lengthSq() < 0.000001) _forward.copy(ctrl.planarForward).normalize();

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    ctrl.move(targetVelocity, delta, _targetQuat);
  });
};

import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";

const _moveVec = new THREE.Vector3();
const _camGaze = new THREE.Vector3();
const _rotationEuler = new THREE.Euler();
const _forward = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();

// ECS system: reads raw keyboard input each frame and drives the local player's
// character controller (steering yaw, movement velocity, facing rotation).
export const updateDefaultPlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    // Car-like steering: A/D rotates the character's heading
    const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);
    const moveInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);

    if (turnInput !== 0) {
      ctrl.steeringYaw += turnInput * playerSettings.turnSpeed * delta;
    }

    const finalYaw = ctrl.steeringYaw;
    _rotationEuler.set(0, finalYaw, 0, 'YXZ');
    _moveVec.set(0, 0, -moveInput).applyEuler(_rotationEuler);
    _moveVec.projectOnPlane(ctrl.up).normalize();

    const targetVelocity = _moveVec.multiplyScalar(Math.abs(moveInput) * playerSettings.movementSpeed * delta);

    _camGaze.set(0, 0, -1).applyEuler(_rotationEuler);
    _forward.copy(_camGaze);
    _forward.projectOnPlane(ctrl.up).normalize();

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    ctrl.move(targetVelocity, delta, _targetQuat);
  });
};

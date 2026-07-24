import { trait } from "koota";
import type { Collider, World, KinematicCharacterController } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { QueryFilterFlags } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { playerSettings } from "@/features/player/constants";

// Koota trait wrapping a Character instance so it can be attached to an ECS entity
export const CharacterRef = trait(() => ({}) as unknown as Character);

// Wraps a Rapier kinematic character controller with planet-surface-aware movement
// (gravity toward the local up vector, ground snapping/autostep, steering yaw).
export class Character {
  world: World;
  characterCollider: Collider;
  characterRigidBody: RapierRigidBody;
  characterController: KinematicCharacterController;
  currentUp = new THREE.Vector3(0, 1, 0);
  oldUp = new THREE.Vector3(0, 1, 0);
  planarForward = new THREE.Vector3(0, 0, -1);

  readonly gravity: number = playerSettings.gravity;
  verticalVelocity: number = 0;
  steeringYaw: number = 0;
  targetTranslation: { x: number, y: number, z: number } | null = null;
  targetRotation: THREE.Quaternion | null = null;

  visualObject: THREE.Object3D | null = null;
  private _visualPos = new THREE.Vector3();

  constructor(world: World, characterCollider: Collider, characterRigidBody: RapierRigidBody) {
    this.world = world;
    this.characterCollider = characterCollider;
    this.characterRigidBody = characterRigidBody;
    // Configure Rapier's kinematic character controller with slope/step/ground-snap behavior from settings
    this.characterController = world.createCharacterController(playerSettings.controller.offset);
    this.characterController.setUp({ x: 0, y: 1, z: 0 });
    this.characterController.setMaxSlopeClimbAngle(playerSettings.controller.maxSlopeClimbAngle);
    this.characterController.enableAutostep(
      playerSettings.controller.autoStep.maxHeight,
      playerSettings.controller.autoStep.minWidth,
      playerSettings.controller.autoStep.includeDynamicBodies
    );
    this.characterController.enableSnapToGround(playerSettings.controller.snapToGround);
    this.characterController.setApplyImpulsesToDynamicBodies(true);
  }

  get collider() {
    return this.world.getCollider(this.characterCollider.handle);
  }

  get position() {
    return this.characterRigidBody.translation();
  }

  // Prefers the visual object's world position (which may be smoothed/interpolated) over the raw physics position
  get visualPosition(): THREE.Vector3 {
    if (this.visualObject) {
      return this.visualObject.getWorldPosition(this._visualPos);
    }
    const t = this.characterRigidBody.translation();
    return this._visualPos.set(t.x, t.y, t.z);
  }

  get rigidBody() {
    return this.characterRigidBody;
  }

  get up() {
    return this.currentUp;
  }

  holdPosition(targetRotation?: THREE.Quaternion) {
    const currentPos = this.characterRigidBody.translation();
    this.verticalVelocity = 0;
    this.targetTranslation = {
      x: currentPos.x,
      y: currentPos.y,
      z: currentPos.z,
    };
    this.characterRigidBody.setNextKinematicTranslation(this.targetTranslation);

    if (targetRotation) {
      this.targetRotation = targetRotation.clone();
      this.characterRigidBody.setNextKinematicRotation(targetRotation);
    }
  }

  // Grounded check: cast a small downward movement and see if the controller actually moved that far
  get isGrounded() {
    const checkDist = 0.05;
    const downVec = this.currentUp.clone().negate().multiplyScalar(checkDist * 1.5);

    this.characterController.computeColliderMovement(this.characterCollider, downVec, QueryFilterFlags.EXCLUDE_SENSORS, undefined, () => true);
    const computed = this.characterController.computedMovement();
    const movedLen = Math.sqrt(computed.x ** 2 + computed.y ** 2 + computed.z ** 2);

    return movedLen < checkDist * 0.5;
  }

  // Advances the character: applies gravity along the local up vector, resolves collisions
  // via the kinematic controller, and stages the next kinematic translation/rotation.
  move(movement: THREE.Vector3, delta: number, targetRotation?: THREE.Quaternion) {
    const currentPos = this.characterRigidBody.translation();

    // 현재 위치를 기반으로 up 벡터를 계산 (동기화 지연을 막기 위해 playerUpVector를 사용하지 않음) 
    this.currentUp.set(currentPos.x, currentPos.y, currentPos.z).normalize();

    this.characterController.setUp(this.currentUp);

    // Reset small downward velocity while grounded (avoids drifting below the surface); otherwise accumulate gravity
    if (this.isGrounded && this.verticalVelocity < 0) {
      this.verticalVelocity = -0.1;
    } else {
      this.verticalVelocity += this.gravity * delta;
    }

    const gravityMovement = this.currentUp.clone().multiplyScalar(this.verticalVelocity * delta);
    const finalMovement = movement.clone().add(gravityMovement);

    // Let Rapier's kinematic controller resolve the desired movement against collisions
    this.characterController.computeColliderMovement(
      this.collider,
      finalMovement,
      QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      () => true
    );

    const computed = this.characterController.computedMovement();

    this.targetTranslation = {
      x: currentPos.x + computed.x,
      y: currentPos.y + computed.y,
      z: currentPos.z + computed.z,
    };

    this.characterRigidBody.setNextKinematicTranslation(this.targetTranslation);

    if (targetRotation) {
      this.targetRotation = targetRotation.clone();
      this.characterRigidBody.setNextKinematicRotation(targetRotation);
    } else {
      // No explicit rotation given: default to upright orientation aligned with local up
      const targetQuat = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        this.currentUp
      );
      this.targetRotation = targetQuat;
      this.characterRigidBody.setNextKinematicRotation(targetQuat);
    }
  }
};

import { hasJumpSupport } from "@/features/player/groundProbe";
import { trait } from "koota";
import type { Collider, World, KinematicCharacterController } from "@dimforge/rapier3d-compat";
import { Capsule, QueryFilterFlags } from "@dimforge/rapier3d-compat";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { playerSettings } from "@/features/player/constants";
import { COLLISION_GROUPS } from "@/global/constants";

// Koota trait wrapping a Character instance so it can be attached to an ECS entity
export const CharacterRef = trait(() => ({}) as unknown as Character);

const _transportQuat = new THREE.Quaternion();
const _colliderLocalOffset = { x: 0, y: 0, z: 0 };
const STAND_UP_CLEARANCE_GROUPS = (0x8000 << 16) | 0x0008;
const _standingClearanceShape = new Capsule(
  playerSettings.standingCollider.halfHeight + playerSettings.standUpClearancePadding,
  playerSettings.standingCollider.radius + playerSettings.standUpClearancePadding
);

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
  aimForward = new THREE.Vector3(0, 0, -1);

  readonly gravity: number = playerSettings.gravity;
  verticalVelocity: number = 0;
  jumpInputWasHeld: boolean = false;
  proneInputWasHeld: boolean = false;
  isProne: boolean = false;
  steeringYaw: number = 0;
  targetTranslation: { x: number, y: number, z: number } | null = null;
  targetRotation: THREE.Quaternion | null = null;
  knockbackVelocity = new THREE.Vector3();

  visualObject: THREE.Object3D | null = null;
  // Point on the animated body the held weapon is carried at, so it follows hops and squash.
  weaponAnchor: THREE.Object3D | null = null;
  private _visualPos = new THREE.Vector3();
  private disposed = false;

  constructor(world: World, characterCollider: Collider, characterRigidBody: RapierRigidBody) {
    this.world = world;
    this.characterCollider = characterCollider;
    this.characterRigidBody = characterRigidBody;
    // Configure Rapier's kinematic character controller with slope/step/ground-snap behavior from settings
    this.characterController = world.createCharacterController(playerSettings.controller.offset);
    try {
      this.initializeController();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private initializeController() {
    this.characterController.setUp({ x: 0, y: 1, z: 0 });
    this.characterController.setMaxSlopeClimbAngle(playerSettings.controller.maxSlopeClimbAngle);
    this.characterController.setMinSlopeSlideAngle(playerSettings.controller.minSlopeSlideAngle);
    this.characterController.enableAutostep(
      playerSettings.controller.autoStep.maxHeight,
      playerSettings.controller.autoStep.minWidth,
      playerSettings.controller.autoStep.includeDynamicBodies
    );
    this.characterController.enableSnapToGround(playerSettings.controller.snapToGround);
    this.characterController.setApplyImpulsesToDynamicBodies(true);

    // 구면의 임의 spawn 지점에서도 첫 프레임부터 올바른 로컬 좌표계 사용
    const spawnPosition = this.characterRigidBody.translation();
    this.currentUp.set(spawnPosition.x, spawnPosition.y, spawnPosition.z).normalize();
    if (this.currentUp.lengthSq() < 0.000001) this.currentUp.set(0, 1, 0);
    this.oldUp.copy(this.currentUp);

    this.planarForward.set(0, 0, -1).projectOnPlane(this.currentUp).normalize();
    if (this.planarForward.lengthSq() < 0.000001) {
      this.planarForward.set(1, 0, 0).projectOnPlane(this.currentUp).normalize();
    }
    this.aimForward.copy(this.planarForward);

    this.characterController.setUp(this.currentUp);
    this.applyPostureCollider();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.world.characterControllers.has(this.characterController)) {
      this.world.removeCharacterController(this.characterController);
    }
    this.visualObject = null;
    this.weaponAnchor = null;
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

  tryJump(inputHeld: boolean, jumpVelocity: number) {
    if (inputHeld && this.isGrounded) {
      if (this.isProne) {
        if (!this.canStandUp()) {
          this.jumpInputWasHeld = inputHeld;
          return;
        }
        this.isProne = false;
        this.applyPostureCollider();
        this.verticalVelocity = jumpVelocity;
      } else {
        this.verticalVelocity = jumpVelocity;
      }
    }

    this.jumpInputWasHeld = inputHeld;
  }

  tryToggleProne(inputHeld: boolean) {
    if (!inputHeld) {
      if (this.isProne && this.canStandUp()) {
        this.isProne = false;
        this.applyPostureCollider();
      }
    } else if (!this.isProne && this.isGrounded) {
      this.isProne = true;
      this.applyPostureCollider();
    }

    this.proneInputWasHeld = inputHeld;
  }

  resetPosture() {
    this.isProne = false;
    this.jumpInputWasHeld = false;
    this.proneInputWasHeld = false;
    this.applyPostureCollider();
  }

  private applyPostureCollider() {
    const settings = this.isProne ? playerSettings.proneCollider : playerSettings.standingCollider;
    const standingExtent = playerSettings.standingCollider.halfHeight + playerSettings.standingCollider.radius;
    const postureExtent = settings.halfHeight + settings.radius;
    const collider = this.collider;
    collider.setHalfHeight(settings.halfHeight);
    collider.setRadius(settings.radius);
    _colliderLocalOffset.y = postureExtent - standingExtent;
    collider.setTranslationWrtParent(_colliderLocalOffset);
    collider.clearShapeCache();
  }

  private canStandUp() {
    const currentPos = this.characterRigidBody.translation();
    const currentRot = this.characterRigidBody.rotation();
    const hit = this.world.intersectionWithShape(
      currentPos,
      currentRot,
      _standingClearanceShape,
      QueryFilterFlags.EXCLUDE_SENSORS,
      STAND_UP_CLEARANCE_GROUPS,
      this.collider,
      this.characterRigidBody,
      (collider) => {
        const membership = (collider.collisionGroups() >>> 16) & 0xffff;
        const remotePlayerGroup = (COLLISION_GROUPS.REMOTE_PLAYER >>> 16) & 0xffff;
        return (membership & remotePlayerGroup) === 0;
      }
    );

    return hit === null;
  }

  // A foot-sized support probe does not mutate the character controller's movement result.
  // Ascending characters cannot re-arm; holding jump repeats only after landing.
  get isGrounded() {
    return hasJumpSupport(this.world, this.collider, this.characterRigidBody, this.currentUp, this.verticalVelocity);
  }

  move(movement: THREE.Vector3, delta: number, targetRotation?: THREE.Quaternion, collisionGroups?: number) {
    const currentPos = this.characterRigidBody.translation();

    this.oldUp.copy(this.currentUp);

    // 현재 위치를 기반으로 up 벡터를 계산 (동기화 지연을 막기 위해 playerUpVector를 사용하지 않음) 
    this.currentUp.set(currentPos.x, currentPos.y, currentPos.z).normalize();

    // 구면 이동 시 이전 접선 방향을 새 up 벡터 기준으로 평행 이동
    const upDot = this.oldUp.dot(this.currentUp);
    if (upDot < -0.999) {
      this.planarForward.projectOnPlane(this.currentUp).normalize();
      if (this.planarForward.lengthSq() < 0.000001) {
        this.planarForward.set(1, 0, 0).projectOnPlane(this.currentUp).normalize();
      }
    } else if (upDot < 0.999999) {
      _transportQuat.setFromUnitVectors(this.oldUp, this.currentUp);
      this.planarForward.applyQuaternion(_transportQuat).normalize();
    }

    this.characterController.setUp(this.currentUp);

    // Reset small downward velocity while grounded (avoids drifting below the surface); otherwise accumulate gravity
    if (this.isGrounded && this.verticalVelocity < 0) {
      this.verticalVelocity = -0.1;
    } else {
      this.verticalVelocity += this.gravity * delta;
    }

    const gravityMovement = this.currentUp.clone().multiplyScalar(this.verticalVelocity * delta);
    // 넉백 속도를 지면 접선으로 유지하고 프레임마다 감쇠
    this.knockbackVelocity.projectOnPlane(this.currentUp);
    const finalMovement = movement.clone().add(gravityMovement)
      .addScaledVector(this.knockbackVelocity, delta);
    this.knockbackVelocity.multiplyScalar(Math.exp(-7 * delta));
    if (this.knockbackVelocity.lengthSq() < 0.01) this.knockbackVelocity.set(0, 0, 0);

    this.characterController.computeColliderMovement(
      this.collider,
      finalMovement,
      QueryFilterFlags.EXCLUDE_SENSORS,
      collisionGroups ?? this.collider.collisionGroups(),
    );

    const computed = this.characterController.computedMovement();
    // The full capsule can rest on a rock edge that the smaller foot probe misses.
    // Do not accumulate falling speed while Rapier is already supporting the body.
    if (this.verticalVelocity < 0 && this.characterController.computedGrounded()) {
      this.verticalVelocity = -0.1;
    }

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

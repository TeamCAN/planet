import { trait } from "koota";
import type { Collider, World, KinematicCharacterController } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { QueryFilterFlags } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { playerSettings } from "@/features/player/constants";

export const CharacterRef = trait(() => ({}) as unknown as Character);

const _transportQuat = new THREE.Quaternion();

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
  targetTranslation: { x: number, y: number, z: number } | null = null;
  targetRotation: THREE.Quaternion | null = null;

  visualObject: THREE.Object3D | null = null;
  private _visualPos = new THREE.Vector3();

  constructor(world: World, characterCollider: Collider, characterRigidBody: RapierRigidBody) {
    this.world = world;
    this.characterCollider = characterCollider;
    this.characterRigidBody = characterRigidBody;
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

    // Seed up/forward from the actual spawn position instead of the world Y axis, so the first
    // parallel-transport step in move() starts from an already-correct frame (no one-shot jump).
    const t = characterRigidBody.translation();
    this.currentUp.set(t.x, t.y, t.z).normalize();
    if (this.currentUp.lengthSq() < 0.000001) this.currentUp.set(0, 1, 0);
    this.oldUp.copy(this.currentUp);

    this.planarForward.set(0, 0, -1).projectOnPlane(this.currentUp).normalize();
    if (this.planarForward.lengthSq() < 0.000001) {
      this.planarForward.set(1, 0, 0).projectOnPlane(this.currentUp).normalize();
    }
  }

  get collider() {
    return this.world.getCollider(this.characterCollider.handle);
  }

  get position() {
    return this.characterRigidBody.translation();
  }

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

  get isGrounded() {
    const checkDist = 0.05;
    const downVec = this.currentUp.clone().negate().multiplyScalar(checkDist * 1.5);

    this.characterController.computeColliderMovement(this.characterCollider, downVec, QueryFilterFlags.EXCLUDE_SENSORS, undefined, () => true);
    const computed = this.characterController.computedMovement();
    const movedLen = Math.sqrt(computed.x ** 2 + computed.y ** 2 + computed.z ** 2);

    return movedLen < checkDist * 0.5;
  }

  move(movement: THREE.Vector3, delta: number, targetRotation?: THREE.Quaternion) {
    const currentPos = this.characterRigidBody.translation();

    // 현재 위치를 기반으로 up 벡터를 계산 (동기화 지연을 막기 위해 playerUpVector를 사용하지 않음)
    this.oldUp.copy(this.currentUp);
    this.currentUp.set(currentPos.x, currentPos.y, currentPos.z).normalize();

    // Parallel-transport planarForward from the old up to the new one every frame, so the
    // player's facing direction stays a genuinely local tangent vector instead of being derived
    // by projecting a world-fixed axis onto the current surface — that projection has no
    // consistent handedness across the sphere and could make steering feel reversed depending on
    // where the player is standing.
    const upDot = this.oldUp.dot(this.currentUp);
    if (upDot < -0.999) {
      // (Nearly) antipodal — the shortest-rotation axis is ill-defined; fall back to a direct
      // projection onto the new tangent plane, which is always well-defined.
      this.planarForward.projectOnPlane(this.currentUp).normalize();
      if (this.planarForward.lengthSq() < 1e-6) {
        this.planarForward.set(1, 0, 0).projectOnPlane(this.currentUp).normalize();
      }
    } else if (upDot < 0.999999) {
      _transportQuat.setFromUnitVectors(this.oldUp, this.currentUp);
      this.planarForward.applyQuaternion(_transportQuat).normalize();
    }

    this.characterController.setUp(this.currentUp);

    if (this.isGrounded && this.verticalVelocity < 0) {
      this.verticalVelocity = -0.1;
    } else {
      this.verticalVelocity += this.gravity * delta;
    }

    const gravityMovement = this.currentUp.clone().multiplyScalar(this.verticalVelocity * delta);
    const finalMovement = movement.clone().add(gravityMovement);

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
      const targetQuat = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        this.currentUp
      );
      this.targetRotation = targetQuat;
      this.characterRigidBody.setNextKinematicRotation(targetQuat);
    }
  }
};

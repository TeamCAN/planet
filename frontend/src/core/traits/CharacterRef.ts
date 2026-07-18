import { trait } from "koota";
import type { Collider, World, KinematicCharacterController } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { QueryFilterFlags } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { playerSettings } from "@/features/player/constants";
import { COLLISION_GROUPS } from "@/global/constants";

export const CharacterRef = trait(() => ({}) as unknown as Character);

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

  move(movement: THREE.Vector3, delta: number, targetRotation?: THREE.Quaternion, ignoreRemotePlayers = false) {
    const currentPos = this.characterRigidBody.translation();

    // 현재 위치를 기반으로 up 벡터를 계산 (동기화 지연을 막기 위해 playerUpVector를 사용하지 않음) 
    this.currentUp.set(currentPos.x, currentPos.y, currentPos.z).normalize();

    this.characterController.setUp(this.currentUp);

    if (this.isGrounded && this.verticalVelocity < 0) {
      this.verticalVelocity = -0.1;
    } else {
      this.verticalVelocity += this.gravity * delta;
    }

    const gravityMovement = this.currentUp.clone().multiplyScalar(this.verticalVelocity * delta);
    const finalMovement = movement.clone().add(gravityMovement);

    // 대쉬 중에는 REMOTE_PLAYER만 충돌 판정에서 제외해 캐릭터가 다른 플레이어를 물리적으로 통과하게 한다.
    // (OBSTACLE/GROUND는 그대로 필터에 남아있어 평소와 동일하게 막힌다)
    this.characterController.computeColliderMovement(
      this.collider,
      finalMovement,
      QueryFilterFlags.EXCLUDE_SENSORS,
      ignoreRemotePlayers ? COLLISION_GROUPS.PLAYER_IGNORE_REMOTE : undefined,
      undefined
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

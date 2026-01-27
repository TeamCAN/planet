import { trait } from "koota";
import type { Collider, World, KinematicCharacterController } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { playerSettings } from "@/features/player/constants";

export const CharacterRef = trait(() => ({}) as unknown as Character);

export class Character {
  world: World;
  characterCollider: Collider;
  characterRigidBody: RapierRigidBody;
  characterController: KinematicCharacterController;

  readonly gravity: number = playerSettings.gravity;
  verticalVelocity: number = 0;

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

  get rigidBody() {
    return this.characterRigidBody;
  }

  get isGrounded() {
    const checkDist = 0.01;
    this.characterController.computeColliderMovement(this.characterCollider, {x: 0, y: -checkDist * 2, z: 0}, undefined, undefined, () => true);
    return Math.abs(this.characterController.computedMovement().y) < checkDist;
  }

  move(movement: THREE.Vector3, delta: number) {
    if (this.isGrounded && this.verticalVelocity < 0) {
      this.verticalVelocity = 0;
    } else {
      this.verticalVelocity += this.gravity * delta;
    }

    const finalMovement = new THREE.Vector3()
      .copy(movement)
      .add(new THREE.Vector3(0, this.verticalVelocity * delta, 0));

    this.characterController.computeColliderMovement(
      this.collider,
      finalMovement,
      undefined,
      undefined,
      () => true
    );

    const computed = this.characterController.computedMovement();
    const currentPos = this.characterRigidBody.translation();

    this.characterRigidBody.setNextKinematicTranslation({
      x: currentPos.x + computed.x,
      y: currentPos.y + computed.y,
      z: currentPos.z + computed.z,
    });
  }
};
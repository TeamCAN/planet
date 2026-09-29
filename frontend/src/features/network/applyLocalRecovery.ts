import * as THREE from 'three';
import type { Character } from '@/core/traits/CharacterRef';
import type { Snowball } from '@/core/traits/SnowballRef';
import type { NetworkTransform, SnowballSyncPayload } from './types';
import { calculateSnowballScoreValue, INITIAL_SNOWBALL_SCORE } from '@/features/snowball/score';

export function recoverCharacter(character: Character, transform: NetworkTransform, preserveHeading = false) {
  const { position, rotation } = transform;
  const oldUp = character.currentUp.clone();
  const currentRotation = character.rigidBody.rotation();
  const oldHeading = character.targetRotation
    ?? new THREE.Quaternion(currentRotation.x, currentRotation.y, currentRotation.z, currentRotation.w);
  character.rigidBody.setTranslation(position, true);
  character.rigidBody.setNextKinematicTranslation(position);
  character.targetTranslation = { ...position };
  character.verticalVelocity = 0;
  character.knockbackVelocity.set(0, 0, 0);
  character.currentUp.set(position.x, position.y, position.z).normalize();
  character.oldUp.copy(character.currentUp);
  character.characterController.setUp(character.currentUp);
  character.targetRotation = preserveHeading
    ? new THREE.Quaternion().setFromUnitVectors(oldUp, character.currentUp).multiply(oldHeading)
    : new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
  character.rigidBody.setRotation(character.targetRotation, true);
  character.rigidBody.setNextKinematicRotation(character.targetRotation);
  character.planarForward.set(0, 0, -1).applyQuaternion(character.targetRotation);
  character.aimForward.copy(character.planarForward);
  character.resetPosture();
}

export function recoverSnowball(snowball: Snowball, snapshot?: SnowballSyncPayload) {
  snowball.setScore(snapshot?.totalScore ?? (snapshot ? calculateSnowballScoreValue(snapshot.radius) : INITIAL_SNOWBALL_SCORE));
  snowball.currentVelocity = 0;
  snowball.kineticEnergy = 0;
  snowball.airVerticalVelocity = 0;
  snowball.isAirborne = false;
  snowball.isCollidingObstacle = false;
  snowball.isCollidingRemotePlayer = false;
  snowball.rigCollisionThisFrame = false;
  snowball.rigDamageCollisionThisFrame = false;
  snowball.rigImpactSpeed = 0;
  snowball.lastPosition = null;
  snowball.latestImpact = null;
  snowball.latestImpactExpiresAt = 0;
  if (snapshot?.position) {
    snowball.targetPosition.copy(snapshot.position);
    snowball.rigidBody.setTranslation(snapshot.position, true);
    snowball.rigidBody.setNextKinematicTranslation(snapshot.position);
  }
}

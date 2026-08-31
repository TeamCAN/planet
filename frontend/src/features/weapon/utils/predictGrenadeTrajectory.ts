import { Ray, type RigidBody, type World as RapierWorld } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import * as THREE from "three";

const GRAVITY_STRENGTH = 9.81;
const LINEAR_DAMPING = 0.18;
const STEP_SECONDS = 0.05;
const MAX_STEPS = 72;
const MAX_DISTANCE = 170;
const GRENADE_PREVIEW_RAY_GROUPS = (0x8000 << 16) | 0x0009;

const _position = new THREE.Vector3();
const _nextPosition = new THREE.Vector3();
const _velocity = new THREE.Vector3();
const _gravity = new THREE.Vector3();
const _segment = new THREE.Vector3();
const _direction = new THREE.Vector3();
const _hitPosition = new THREE.Vector3();

export interface GrenadeTrajectoryPrediction {
  points: THREE.Vector3[];
  impactPosition: THREE.Vector3 | null;
}

export interface GrenadeTrajectoryInput {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rapierWorld: RapierWorld;
  ignoredRigidBody?: RigidBody;
}

export function predictGrenadeTrajectory(input: GrenadeTrajectoryInput, target: GrenadeTrajectoryPrediction) {
  target.points.length = 0;
  target.impactPosition = null;

  _position.copy(input.position);
  _velocity.copy(input.velocity);
  target.points.push(_position.clone());

  let traveled = 0;
  for (let i = 0; i < MAX_STEPS && traveled < MAX_DISTANCE; i += 1) {
    if (_position.lengthSq() > 0.000001) {
      _gravity.copy(_position).normalize().multiplyScalar(-GRAVITY_STRENGTH);
      _velocity.addScaledVector(_gravity, STEP_SECONDS);
    }

    _velocity.multiplyScalar(Math.exp(-LINEAR_DAMPING * STEP_SECONDS));
    _nextPosition.copy(_position).addScaledVector(_velocity, STEP_SECONDS);
    _segment.subVectors(_nextPosition, _position);

    const segmentLength = _segment.length();
    if (segmentLength <= 0.000001) break;

    _direction.copy(_segment).multiplyScalar(1 / segmentLength);
    const hit = input.rapierWorld.castRay(
      new Ray(_position, _direction),
      segmentLength,
      true,
      undefined,
      GRENADE_PREVIEW_RAY_GROUPS,
      undefined,
      input.ignoredRigidBody,
    );

    if (hit) {
      _hitPosition.copy(_position).addScaledVector(_direction, hit.timeOfImpact);
      target.points.push(_hitPosition.clone());
      target.impactPosition = _hitPosition.clone();
      return target;
    }

    traveled += segmentLength;
    _position.copy(_nextPosition);
    target.points.push(_position.clone());
  }

  return target;
}

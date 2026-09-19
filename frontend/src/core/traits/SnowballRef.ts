import { trait } from "koota";
import type { RapierRigidBody } from "@react-three/rapier";
import { snowballSettings } from "@/features/snowball/constants";
import * as THREE from "three";
import { v4 as createUuid } from "uuid";
import type { SnowballImpactPayload } from "@/features/network/types";

// Koota trait wrapping a Snowball instance so it can be attached to an ECS entity
export const SnowballRef = trait(() => ({}) as unknown as Snowball);

// Runtime state for a rollable/growable snowball: physics body, size, velocity/energy,
// collision state, and the position/rotation the render/physics systems should apply.
export class Snowball {
    id = createUuid();
    rigidBody: RapierRigidBody;
    radius = snowballSettings.initialRadius;
    currentVelocity = 0;
    isCollidingObstacle = false;
    isCollidingRemotePlayer = false;
    kineticEnergy = 0;
    lastDamage = 0;
    rollingTime = 0;
    lastPosition: THREE.Vector3 | null = null;
    isAirborne = false;
    airVerticalVelocity = 0;
    rigCollisionThisFrame = false;
    rigDamageCollisionThisFrame = false;
    rigImpactSpeed = 0;
    latestImpact: SnowballImpactPayload | null = null;
    latestImpactExpiresAt = 0;
    // 시스템이 매 프레임 기록 → 렌더러가 직접 읽어 interpolation 우회
    targetPosition = new THREE.Vector3();
    targetRotation = new THREE.Quaternion();

    constructor(rigidBody: RapierRigidBody) {
        this.rigidBody = rigidBody;
    }

    // Exposes the system-computed target position/rotation as the canonical current transform
    get position() {
      return this.targetPosition;
    }

    get rotation() {
      return this.targetRotation;
    }

    // 디버그 패널(useSnowballLeva) 등 기존 소비처와의 하위호환용 집계 필드
    get isColliding() {
      return this.isCollidingObstacle || this.isCollidingRemotePlayer;
    }
}

import { trait } from "koota";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { v4 as createUuid } from "uuid";
import { calculateSnowballRadius, INITIAL_SNOWBALL_SCORE, MIN_SNOWBALL_SCORE } from "@/features/snowball/score";

// Koota trait wrapping a Snowball instance so it can be attached to an ECS entity
export const SnowballRef = trait(() => ({}) as unknown as Snowball);

// Runtime state for a rollable/growable snowball: physics body, size, velocity/energy,
// collision state, and the position/rotation the render/physics systems should apply.
export class Snowball {
    id = createUuid();
    rigidBody: RapierRigidBody;
    private scoreValue = INITIAL_SNOWBALL_SCORE;
    currentVelocity = 0;
    isCollidingObstacle = false;
    isCollidingRemotePlayer = false;
    kineticEnergy = 0;
    lastDamage = 0;
    lastPosition: THREE.Vector3 | null = null;
    isAirborne = false;
    airVerticalVelocity = 0;
    // 푸시 리그 충돌은 출처별로 나눈다. 원격 눈덩이에 막힌 걸 장애물로 치면
    // 피격자가 장애물 자해를 먹는다.
    rigObstacleCollisionThisFrame = false;
    rigRemoteCollisionThisFrame = false;
    rigDamageCollisionThisFrame = false; // 장애물 전용 — 원격 충돌 자해는 대시 가격자에게만
    rigImpactSpeed = 0;
    // 이번 프레임에 부딪힌 장애물 콜라이더 handle (큰 눈덩이의 장애물 파괴 판정용)
    obstacleHitHandles = new Set<number>();
    // 시스템이 매 프레임 기록 → 렌더러가 직접 읽어 interpolation 우회
    targetPosition = new THREE.Vector3();
    targetRotation = new THREE.Quaternion();

    constructor(rigidBody: RapierRigidBody) {
        this.rigidBody = rigidBody;
    }

    get score() {
      return this.scoreValue;
    }

    get radius() {
      return calculateSnowballRadius(this.scoreValue);
    }

    setScore(score: number) {
      this.scoreValue = Math.max(MIN_SNOWBALL_SCORE, Number.isFinite(score) ? score : INITIAL_SNOWBALL_SCORE);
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

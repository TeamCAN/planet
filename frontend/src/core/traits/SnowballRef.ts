import { trait } from "koota";
import type { RapierRigidBody } from "@react-three/rapier";
import { snowballSettings } from "@/features/snowball/constants";
import * as THREE from "three";

export const SnowballRef = trait(() => ({}) as unknown as Snowball);

export class Snowball {
    id = crypto.randomUUID();
    rigidBody: RapierRigidBody;
    radius = snowballSettings.initialRadius;
    currentVelocity = 0;
    isCollidingObstacle = false;
    isCollidingRemotePlayer = false;
    kineticEnergy = 0;
    lastDamage = 0;
    rollingTime = 0;
    lastPosition: THREE.Vector3 | null = null;
    // 시스템이 매 프레임 기록 → 렌더러가 직접 읽어 interpolation 우회
    targetPosition = new THREE.Vector3();
    targetRotation = new THREE.Quaternion();

    constructor(rigidBody: RapierRigidBody) {
        this.rigidBody = rigidBody;
    }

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

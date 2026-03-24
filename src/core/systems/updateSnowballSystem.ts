import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { World as RapierWorld, Ball } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { COLLISION_GROUPS } from "@/global/constants";

const _playerPos = new THREE.Vector3();
const _playerUp = new THREE.Vector3();
const _playerRotation = new THREE.Quaternion();
const _horizontalOffset = new THREE.Vector3();
const _intendedPos = new THREE.Vector3();
const _downDirection = new THREE.Vector3();
const _searchOrigin = new THREE.Vector3();

// 눈덩이 시스템 상태 (거리 계산용)
let lastPosition: THREE.Vector3 | null = null;
let distanceTraveled = 0;

// 충돌 감지 여부 플래그
let isCollidingWithObstacle = false;

// 충돌 쿨다운 (매 프레임 감소 방지)
let collisionCooldown = 0;
const COLLISION_COOLDOWN_TIME = 0.5; // 0.5초마다 한 번만 데미지

/**
 * 운동에너지 기반 충돌 데미지 계산
 * - 빠를수록, 클수록 더 많이 깎임
 * - 에너지 임계값 미만일 경우 0 반환 (정지/저속 완전 무시)
 */
function calcCollisionDamage(currentRadius: number): number {
    const velocity = Math.abs(useSnowballStore.getState().currentVelocity);
    const mass = currentRadius ** 3; // 구 부피에 비례
    const kineticEnergy = 0.5 * mass * velocity * velocity;

    // 디버그용 에너지 값 저장
    useSnowballStore.getState().setKineticEnergy(kineticEnergy);

    const ENERGY_THRESHOLD = 2.0;
    if (kineticEnergy < ENERGY_THRESHOLD) {
        return 0; // 정지/저속은 완전 무시
    }

    const BASE_DAMAGE = 0.01;
    const ENERGY_SCALE = 0.008; // 감소 스케일 더 축소
    const damage = BASE_DAMAGE + Math.log1p(kineticEnergy) * ENERGY_SCALE;
    return Math.min(damage, 0.15); // 최대 0.15 클램프
}

export const updateSnowballSystem = (world: World, rapierWorld: RapierWorld, delta: number) => {
    // 1. 플레이어 정보 획득
    let hasPlayer = false;
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        if (ctrl.targetTranslation) {
            _playerPos.set(ctrl.targetTranslation.x, ctrl.targetTranslation.y, ctrl.targetTranslation.z);
        } else {
            _playerPos.copy(ctrl.position as THREE.Vector3);
        }
        _playerUp.copy(ctrl.up);
        _playerRotation.copy(ctrl.rigidBody.rotation() as unknown as THREE.Quaternion);
        hasPlayer = true;
    });

    if (!hasPlayer) return;

    // 2. 눈덩이 상태 업데이트
    world.query(SnowballRef).updateEach(([snowball]) => {
        const rb = snowball.rigidBody;
        if (!rb) return;

        const currentRadius = useSnowballStore.getState().radius;

        // 플레이어 정면 오프셋 계산
        const zOffset = snowballSettings.pushOffset + currentRadius;
        _horizontalOffset.set(0, 0, zOffset).applyQuaternion(_playerRotation);
        _intendedPos.copy(_playerPos).add(_horizontalOffset);

        // 지면 찾기 (충돌 그룹 필터링 적용: GROUND만 감지)
        _downDirection.copy(_playerUp).negate();
        _searchOrigin.copy(_intendedPos).add(_playerUp.clone().multiplyScalar(2)); // 너무 높지 않게 설정하여 점핑 방지

        const surfaceInfo = PhysicsService.getSurfaceInfo(
            rapierWorld,
            _searchOrigin,
            _downDirection,
            10,
            rb,
            COLLISION_GROUPS.GROUND
        );

        let targetPos: THREE.Vector3;
        if (surfaceInfo) {
            // 지면 위 수직 오프셋 적용
            targetPos = surfaceInfo.hitPoint.clone().add(surfaceInfo.hitNormal.clone().multiplyScalar(currentRadius));
        } else {
            targetPos = _intendedPos.clone();
        }

        // --- 충돌 감지 로직 추가 (OBSTACLE) ---
        const snowballShape = new Ball(currentRadius * 0.95); // 약간 작게 설정하여 지면과의 미세한 충돌 무시
        isCollidingWithObstacle = false;

        rapierWorld.intersectionsWithShape(targetPos, _playerRotation, snowballShape, (collider) => {
            // 본인(눈덩이)의 콜라이더는 제외
            if (collider.parent()?.handle === rb.handle) return true;

            const membership = (collider.collisionGroups() >> 16) & 0xffff;
            if (membership & 0x0008) { // OBSTACLE 그룹 (0x0008)
                isCollidingWithObstacle = true;
                return false; // 중지
            }
            return true; // 계속
        });

        useSnowballStore.getState().setIsColliding(isCollidingWithObstacle);

        // 쿨다운 차감 (충돌 여부와 상관없이 계속 감소)
        if (collisionCooldown > 0) {
            collisionCooldown -= delta;
        }

        if (isCollidingWithObstacle) {
            if (collisionCooldown <= 0) {
                const damage = calcCollisionDamage(currentRadius);
                if (damage > 0) {
                    const newRadius = Math.max(snowballSettings.initialRadius, currentRadius - damage);
                    if (newRadius !== currentRadius) {
                        useSnowballStore.getState().setRadius(newRadius);
                        // 거리를 0으로 초기화하는 대신, 줄어든 반지름에 맞춰 거리를 역산 (스냅 방지)
                        distanceTraveled = Math.max(0, (newRadius - snowballSettings.initialRadius) / snowballSettings.growthFactor);
                    }
                    useSnowballStore.getState().setLastDamage(damage);
                    collisionCooldown = COLLISION_COOLDOWN_TIME; // 쿨다운 리셋 (0.5초)
                }
            }
        }

        // 물리 객체 이동
        rb.setNextKinematicTranslation(targetPos);
        rb.setNextKinematicRotation(_playerRotation);

        // 성장 로직 (장애물과 충돌 중이 아닐 때만 성장)
        if (!isCollidingWithObstacle && lastPosition) {
            const dist = targetPos.distanceTo(lastPosition);
            if (dist > 0.001) {
                distanceTraveled += dist;
                const newRadius = Math.min(
                    snowballSettings.initialRadius + distanceTraveled * snowballSettings.growthFactor,
                    snowballSettings.maxRadius
                );

                if (newRadius !== currentRadius) {
                    useSnowballStore.getState().setRadius(newRadius);
                }
            }
        }

        if (!lastPosition) lastPosition = new THREE.Vector3();
        lastPosition.copy(targetPos);
    });
};

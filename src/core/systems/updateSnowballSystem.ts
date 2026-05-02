import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { World as RapierWorld, Ball } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { COLLISION_GROUPS, NETWORK_SYNC_INTERVAL } from "@/global/constants";
import { useNetworkStore } from "@/features/network/usePeerNetwork";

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
let syncElapsed = 0;

const _castDirection = new THREE.Vector3();
const _castOrigin = new THREE.Vector3();
const _targetOffset = new THREE.Vector3();
const _smoothedTargetPos = new THREE.Vector3();

// Ball 객체 캐시 — radius가 바뀔 때만 재생성
let _cachedRadius = -1;
let _castBall = new Ball(0.45);
let _intersectBall = new Ball(0.475);

/**
 * 운동에너지 기반 충돌 데미지 계산
 * - 빠를수록, 클수록 더 많이 깎임
 * - 에너지 임계값 미만일 경우 0 반환 (정지/저속 완전 무시)
 */
function calcKineticEnergy(currentRadius: number): number {
    const velocity = Math.abs(useSnowballStore.getState().currentVelocity);
    const mass = currentRadius ** 3; // 구 부피에 비례
    const kineticEnergy = 0.5 * mass * velocity * velocity;

    // kineticEnergy는 시스템 루프 하단에서 다른 물리량과 함께 통합 업데이트함
    return kineticEnergy;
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

        // Ball 캐시 갱신 (radius 변경 시에만)
        if (Math.abs(currentRadius - _cachedRadius) > 0.001) {
            _castBall = new Ball(currentRadius * 0.9);
            _intersectBall = new Ball(currentRadius * 0.95);
            _cachedRadius = currentRadius;
        }

        // 플레이어 정면 오프셋 계산
        const zOffset = snowballSettings.pushOffset + currentRadius;
        _horizontalOffset.set(0, 0, zOffset).applyQuaternion(_playerRotation);
        _intendedPos.copy(_playerPos).add(_horizontalOffset);

        // 지면 찾기 — searchOrigin을 충분히 높여 지형 내부 진입 방지
        _downDirection.copy(_playerUp).negate();
        const searchHeight = currentRadius + 3;
        _searchOrigin.copy(_intendedPos).addScaledVector(_playerUp, searchHeight);

        const surfaceInfo = PhysicsService.getSurfaceInfo(
            rapierWorld,
            _searchOrigin,
            _downDirection,
            searchHeight + 5,
            rb,
            COLLISION_GROUPS.GROUND
        );

        let targetPos: THREE.Vector3;
        // toi가 0에 가까우면 origin이 지형 내부에 있다는 의미 → solid=true 오탐이므로 무시
        if (surfaceInfo && surfaceInfo.timeOfImpact > 0.05) {
            _targetOffset.copy(surfaceInfo.hitNormal).multiplyScalar(currentRadius);
            targetPos = surfaceInfo.hitPoint.clone().add(_targetOffset);
        } else {
            targetPos = _intendedPos.clone();
        }

        // --- 장애물 회피 (Climbing 방지) 로직 ---
        if (lastPosition) {
            _castOrigin.copy(lastPosition);
            _castDirection.copy(targetPos).sub(lastPosition);
            const distance = _castDirection.length();
            
            if (distance > 0.001) {
                _castDirection.normalize();
                
                // (SNOWBALL membership << 16) | OBSTACLE filter: 자신(눈덩이)은 감지 제외, 장애물만 감지
                const SNOWBALL_VS_OBSTACLE = (0x0004 << 16) | 0x0008;
                const hit = rapierWorld.castShape(
                    _castOrigin,
                    _playerRotation,
                    _castDirection,
                    _castBall,
                    distance,
                    0,
                    true,
                    SNOWBALL_VS_OBSTACLE
                );

                if (hit) {
                    // 장애물에 걸리면 타겟 위치를 히트 지점으로 조정
                    targetPos.copy(_castOrigin).add(_castDirection.multiplyScalar(hit.time_of_impact));
                }
            }
        }

        // --- 충돌 감지 로직 추가 (OBSTACLE) ---
        isCollidingWithObstacle = false;

        rapierWorld.intersectionsWithShape(targetPos, _playerRotation, _intersectBall, (collider) => {
            // 본인(눈덩이)의 콜라이더는 제외
            if (collider.parent()?.handle === rb.handle) return true;

            const membership = (collider.collisionGroups() >> 16) & 0xffff;
            if (membership & 0x0008) { // OBSTACLE 그룹 (0x0008)
                isCollidingWithObstacle = true;
                return false; // 중지
            }
            return true; // 계속
        });

        // --- 스토어 상태 통합 업데이트 준비 ---
        let kineticEnergy = 0;
        let lastDamage = useSnowballStore.getState().lastDamage;
        let updatedRadius = currentRadius;

        // 쿨다운 차감 (충돌 여부와 상관없이 계속 감소)
        if (collisionCooldown > 0) {
            collisionCooldown -= delta;
        }

        if (isCollidingWithObstacle) {
            kineticEnergy = calcKineticEnergy(currentRadius);
            
            if (collisionCooldown <= 0) {
                const damage = kineticEnergy < snowballSettings.energyThreshold ? 0 : 
                    Math.min(snowballSettings.baseDamage + Math.log1p(kineticEnergy) * snowballSettings.energyScale, snowballSettings.maxDamage);

                if (damage > 0) {
                    updatedRadius = Math.max(snowballSettings.initialRadius, currentRadius - damage);
                    if (updatedRadius !== currentRadius) {
                        distanceTraveled = Math.max(0, (updatedRadius - snowballSettings.initialRadius) / snowballSettings.growthFactor);
                    }
                    lastDamage = damage;
                    collisionCooldown = snowballSettings.collisionCooldown;
                }
            }
        } else {
            // 충돌 중이 아닐 때만 에너지 계산 (디버그용)
            const velocity = Math.abs(useSnowballStore.getState().currentVelocity);
            kineticEnergy = 0.5 * (currentRadius ** 3) * velocity * velocity;
        }

        // 물리 객체 이동 (스무딩 적용 — 레이캐스트 노이즈로 인한 순간 점프 완화)
        if (!lastPosition) {
            _smoothedTargetPos.copy(targetPos);
        } else {
            _smoothedTargetPos.lerp(targetPos, Math.min(delta * 30, 1));
        }
        rb.setNextKinematicTranslation(_smoothedTargetPos);
        rb.setNextKinematicRotation(_playerRotation);

        // 성장 로직 (장애물과 충돌 중이 아닐 때만 성장)
        if (!isCollidingWithObstacle && lastPosition) {
            const dist = targetPos.distanceTo(lastPosition);
            if (dist > 0.001) {
                distanceTraveled += dist;
                updatedRadius = Math.min(
                    snowballSettings.initialRadius + distanceTraveled * snowballSettings.growthFactor,
                    snowballSettings.maxRadius
                );
            }
        }

        // 스토어 상태 일괄 업데이트
        useSnowballStore.getState().setPhysicsUpdate({
            isColliding: isCollidingWithObstacle,
            kineticEnergy,
            lastDamage
        });
        
        if (updatedRadius !== currentRadius) {
            useSnowballStore.getState().setRadius(updatedRadius);
        }

        if (!lastPosition) lastPosition = new THREE.Vector3();
        lastPosition.copy(_smoothedTargetPos);

        // --- 네트워크 동기화 (20Hz) ---
        syncElapsed += delta;
        if (syncElapsed * 1000 > NETWORK_SYNC_INTERVAL) {
            syncElapsed %= (NETWORK_SYNC_INTERVAL / 1000);

            const myPeerId = useNetworkStore.getState().myPeerId;
            const syncSnowball = useNetworkStore.getState().syncSnowball;

            if (myPeerId) {
                const snowballData = {
                    position: { x: targetPos.x, y: targetPos.y, z: targetPos.z },
                    rotation: { x: _playerRotation.x, y: _playerRotation.y, z: _playerRotation.z, w: _playerRotation.w },
                    radius: updatedRadius,
                };
                useSnowballStore.getState().updateSnowball(myPeerId, snowballData);
                syncSnowball?.(myPeerId, snowballData.position, snowballData.rotation, updatedRadius);
            }
        }
    });
};

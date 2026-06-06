import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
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

let isCollidingWithObstacle = false;
let _localPlayerRbHandle: number | null = null;

let collisionCooldown = 0;
let syncElapsed = 0;

const _castDirection = new THREE.Vector3();
const _castOrigin = new THREE.Vector3();
const _targetOffset = new THREE.Vector3();
const _smoothedTargetPos = new THREE.Vector3();
const _positionDelta = new THREE.Vector3();

let _cachedRadius = -1;
let _castBall = new Ball(0.45);
let _intersectBall = new Ball(0.475);

function calcKineticEnergy(velocity: number, currentRadius: number): number {
    const mass = currentRadius ** 3;
    const kineticEnergy = 0.5 * mass * velocity * velocity;
    return kineticEnergy;
}

export const updateSnowballSystem = (world: World, rapierWorld: RapierWorld, delta: number) => {
    let hasPlayer = false;
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        if (ctrl.targetTranslation) {
            _playerPos.set(ctrl.targetTranslation.x, ctrl.targetTranslation.y, ctrl.targetTranslation.z);
        } else {
            _playerPos.copy(ctrl.position as THREE.Vector3);
        }
        _playerUp.copy(ctrl.up);
        _playerRotation.copy(ctrl.rigidBody.rotation() as unknown as THREE.Quaternion);
        _localPlayerRbHandle = ctrl.rigidBody.handle;
        hasPlayer = true;
    });

    if (!hasPlayer) return;

    world.query(SnowballRef).updateEach(([snowball]) => {
        const rb = snowball.rigidBody;
        if (!rb) return;

        const currentRadius = snowball.radius;

        if (Math.abs(currentRadius - _cachedRadius) > 0.001) {
            _castBall = new Ball(currentRadius * 0.9);
            _intersectBall = new Ball(currentRadius * 0.95);
            _cachedRadius = currentRadius;
        }

        const zOffset = snowballSettings.pushOffset + currentRadius;
        _horizontalOffset.set(0, 0, zOffset).applyQuaternion(_playerRotation);
        _intendedPos.copy(_playerPos).add(_horizontalOffset);

        _downDirection.copy(_playerUp).negate();
        // 탐색 시작점을 충분히 높여 울퉁불퉁한 지형 내부 진입 방지 (소형 눈덩이 기준 여유 확보)
        const searchHeight = currentRadius + 5;
        _searchOrigin.copy(_intendedPos).addScaledVector(_playerUp, searchHeight);

        const surfaceInfo = PhysicsService.getSurfaceInfo(
            rapierWorld,
            _searchOrigin,
            _downDirection,
            searchHeight + 5,
            rb,
            COLLISION_GROUPS.GROUND_RAY_FILTER
        );

        const isOnGround = !!(surfaceInfo && surfaceInfo.timeOfImpact > 0.05);

        let targetPos: THREE.Vector3;
        if (surfaceInfo && surfaceInfo.timeOfImpact > 0.05) {
            // hitNormal 대신 playerUp 사용 — 울퉁불퉁한 지형의 법선 변동으로 인한 진동 방지
            _targetOffset.copy(_playerUp).multiplyScalar(currentRadius);
            targetPos = surfaceInfo.hitPoint.clone().add(_targetOffset);
        } else {
            // 레이캐스트 실패 시 직전 스무딩 위치 유지 (공중으로 튀는 현상 방지)
            targetPos = snowball.lastPosition ? _smoothedTargetPos.clone() : _intendedPos.clone();
        }

        if (snowball.lastPosition) {
            _castOrigin.copy(snowball.lastPosition);
            _castDirection.copy(targetPos).sub(snowball.lastPosition);
            const distance = _castDirection.length();

            if (distance > 0.001) {
                _castDirection.normalize();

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
                    targetPos.copy(_castOrigin).add(_castDirection.multiplyScalar(hit.time_of_impact));
                }
            }
        }

        isCollidingWithObstacle = false;

        rapierWorld.intersectionsWithShape(targetPos, _playerRotation, _intersectBall, (collider) => {
            if (collider.parent()?.handle === rb.handle) return true;
            if (collider.parent()?.handle === _localPlayerRbHandle) return true;

            const membership = (collider.collisionGroups() >> 16) & 0xffff;
            if (membership & 0x0008) {
                isCollidingWithObstacle = true;
                return false;
            }
            if (membership & 0x0002) {
                isCollidingWithObstacle = true;
                return false;
            }
            return true;
        });

        let kineticEnergy = 0;
        let lastDamage = snowball.lastDamage;
        let updatedRadius = currentRadius;

        if (collisionCooldown > 0) {
            collisionCooldown -= delta;
        }

        if (isCollidingWithObstacle) {
            kineticEnergy = calcKineticEnergy(Math.abs(snowball.currentVelocity), currentRadius);

            const { isInvincible } = usePlayerStatsStore.getState();
            if (!isInvincible && collisionCooldown <= 0) {
                const damage = kineticEnergy < snowballSettings.energyThreshold ? 0 :
                    Math.min(snowballSettings.baseDamage + Math.log1p(kineticEnergy) * snowballSettings.energyScale, snowballSettings.maxDamage);

                if (damage > 0) {
                    updatedRadius = Math.max(snowballSettings.initialRadius, currentRadius - damage);
                    if (updatedRadius !== currentRadius) {
                        snowball.rollingTime = Math.max(0, (updatedRadius - snowballSettings.initialRadius) / snowballSettings.growthFactor);
                    }
                    lastDamage = damage;
                    collisionCooldown = snowballSettings.collisionCooldown;
                }
            }
        } else {
            const velocity = Math.abs(snowball.currentVelocity);
            kineticEnergy = 0.5 * (currentRadius ** 3) * velocity * velocity;
        }

        if (!snowball.lastPosition) {
            _smoothedTargetPos.copy(targetPos);
        } else {
            const { isDashing } = usePlayerStatsStore.getState();
            if (isDashing) {
                // 대시 중: 스무딩 없이 즉시 따라가서 플레이어와 간격 유지
                _smoothedTargetPos.copy(targetPos);
            } else {
                // 수직(지형 요철) / 수평 분리 스무딩
                // 수직을 느리게 → 폴리곤 경계마다 hitPoint가 튀는 현상 흡수
                // 수평을 빠르게 → 플레이어 추종 반응성 유지
                _positionDelta.subVectors(targetPos, _smoothedTargetPos);
                const vertComponent = _positionDelta.dot(_playerUp);
                _positionDelta.addScaledVector(_playerUp, -vertComponent); // 수평 성분만 남김
                _smoothedTargetPos.add(_positionDelta.multiplyScalar(Math.min(delta * 20, 1)));
                _smoothedTargetPos.addScaledVector(_playerUp, vertComponent * Math.min(delta * 8, 1));
            }
        }
        rb.setNextKinematicTranslation(_smoothedTargetPos);
        rb.setNextKinematicRotation(_playerRotation);
        snowball.targetPosition.copy(_smoothedTargetPos);
        snowball.targetRotation.copy(_playerRotation);

        if (!isCollidingWithObstacle && snowball.lastPosition) {
            const dist = targetPos.distanceTo(snowball.lastPosition);
            if (isOnGround && dist > 0.001) {
                snowball.rollingTime += delta;
                updatedRadius = Math.min(
                    snowballSettings.initialRadius + snowball.rollingTime * snowballSettings.growthFactor,
                    snowballSettings.maxRadius
                );
            }
        }

        snowball.isColliding = isCollidingWithObstacle;
        snowball.kineticEnergy = kineticEnergy;
        snowball.lastDamage = lastDamage;
        if (updatedRadius !== currentRadius) {
            snowball.radius = updatedRadius;
        }

        if (!snowball.lastPosition) snowball.lastPosition = new THREE.Vector3();
        snowball.lastPosition.copy(_smoothedTargetPos);

        syncElapsed += delta;
        if (syncElapsed * 1000 > NETWORK_SYNC_INTERVAL) {
            syncElapsed %= (NETWORK_SYNC_INTERVAL / 1000);

            const myPeerId = useNetworkStore.getState().peerId;
            const syncSnowball = useNetworkStore.getState().syncSnowball;

            if (myPeerId) {
                const snowballData = {
                    position: { x: targetPos.x, y: targetPos.y, z: targetPos.z },
                    rotation: { x: _playerRotation.x, y: _playerRotation.y, z: _playerRotation.z, w: _playerRotation.w },
                    radius: updatedRadius,
                };
                useSnowballStore.getState().updateSnowball(myPeerId, snowballData);
                syncSnowball?.({
                    snowballId: myPeerId,
                    ownerPeerId: myPeerId,
                    position: snowballData.position,
                    radius: updatedRadius,
                });
            }
        }
    });
};

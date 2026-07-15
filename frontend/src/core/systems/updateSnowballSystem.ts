import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { World as RapierWorld, Ball } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { COLLISION_GROUPS } from "@/global/constants";

// Reused scratch vectors to avoid per-frame allocations
const _playerPos = new THREE.Vector3();
const _playerUp = new THREE.Vector3();
const _playerRotation = new THREE.Quaternion();
const _horizontalOffset = new THREE.Vector3();
const _intendedPos = new THREE.Vector3();
const _downDirection = new THREE.Vector3();
const _searchOrigin = new THREE.Vector3();

let isCollidingWithObstacle = false;
const _localPlayerRbHandle: number | null = null;

// Prevents repeated damage from the same sustained collision
let collisionCooldown = 0;

const _castDirection = new THREE.Vector3();
const _castOrigin = new THREE.Vector3();
const _targetOffset = new THREE.Vector3();

// Cached collision shapes sized to the snowball's radius, rebuilt only when the radius changes
let _cachedRadius = -1;
let _castBall = new Ball(0.45);
let _intersectBall = new Ball(0.475);

// Kinetic energy scales with mass (approximated from radius cubed) and velocity squared,
// used to derive impact damage on collision.
function calcKineticEnergy(velocity: number, currentRadius: number): number {
    const mass = currentRadius ** 3;
    const kineticEnergy = 0.5 * mass * velocity * velocity;
    return kineticEnergy;
}

// Drives the snowball each frame: follows the player, snaps to the ground surface,
// detects obstacle collisions to apply damage/shrink the ball, and grows it while rolling.
export const updateSnowballSystem = (world: World, rapierWorld: RapierWorld, delta: number) => {
    let hasPlayer = false;
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        // Prefer the not-yet-committed target translation/rotation for lower-latency tracking
        if (ctrl.targetTranslation) {
            _playerPos.set(ctrl.targetTranslation.x, ctrl.targetTranslation.y, ctrl.targetTranslation.z);
        } else {
            _playerPos.copy(ctrl.position as THREE.Vector3);
        }
        _playerUp.copy(ctrl.up);
        const playerRotation = ctrl.targetRotation ?? ctrl.rigidBody.rotation();
        _playerRotation.set(playerRotation.x, playerRotation.y, playerRotation.z, playerRotation.w);
        hasPlayer = true;
    });

    if (!hasPlayer) return;

    world.query(SnowballRef).updateEach(([snowball]) => {
        const rb = snowball.rigidBody;
        if (!rb) return;

        const currentRadius = snowball.radius;

        // Rebuild the cast/intersection shapes only when the radius actually changed
        if (Math.abs(currentRadius - _cachedRadius) > 0.001) {
            _castBall = new Ball(currentRadius * 0.9);
            _intersectBall = new Ball(currentRadius * 0.95);
            _cachedRadius = currentRadius;
        }

        // Push the ball ahead of/behind the player based on configured offset and current size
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

        // Resolve where the ball should sit: on the raycast-detected surface, or hold its last position on failure
        let targetPos: THREE.Vector3;
        if (surfaceInfo && surfaceInfo.timeOfImpact > 0.05) {
            // hitNormal 대신 playerUp 사용 — 울퉁불퉁한 지형의 법선 변동으로 인한 진동 방지
            _targetOffset.copy(_playerUp).multiplyScalar(currentRadius);
            targetPos = surfaceInfo.hitPoint.clone().add(_targetOffset);
        } else {
            // 레이캐스트 실패 시 직전 위치 유지 (공중으로 튀는 현상 방지)
            targetPos = snowball.lastPosition ? snowball.lastPosition.clone() : _intendedPos.clone();
        }

        // Sweep-cast from the last position to the new target to catch obstacles the ball would pass through in one frame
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

        // Check what the ball currently overlaps at its resolved position, ignoring itself and the local player
        rapierWorld.intersectionsWithShape(targetPos, _playerRotation, _intersectBall, (collider) => {
            if (collider.parent()?.handle === rb.handle) return true;
            if (collider.parent()?.handle === _localPlayerRbHandle) return true;

            const membership = (collider.collisionGroups() >> 16) & 0xffff;
            
            const obstacleGroup = (COLLISION_GROUPS.OBSTACLE >> 16) & 0xffff;
            const groundGroup = (COLLISION_GROUPS.GROUND >> 16) & 0xffff;
            const remotePlayerGroup = (COLLISION_GROUPS.REMOTE_PLAYER >> 16) & 0xffff;

            // 1. GROUND(지형)는 가파른 경사에서 장애물로 인식되는 것을 막기 위해 명시적으로 충돌 검사에서 제외
            if (membership & groundGroup) {
                return true;
            }

            // 2. 장애물(OBSTACLE)이거나 다른 플레이어(REMOTE_PLAYER)인 경우에만 튕겨나가는 충돌로 인정
            if ((membership & obstacleGroup) || (membership & remotePlayerGroup)) {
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
            // On obstacle impact, convert kinetic energy into damage (log-scaled, capped) that shrinks the ball
            kineticEnergy = calcKineticEnergy(Math.abs(snowball.currentVelocity), currentRadius);

            const { isInvincible } = usePlayerStatsStore.getState();
            if (!isInvincible && collisionCooldown <= 0) {
                const damage = kineticEnergy < snowballSettings.energyThreshold ? 0 :
                    Math.min(snowballSettings.baseDamage + Math.log1p(kineticEnergy) * snowballSettings.energyScale, snowballSettings.maxDamage);

                if (damage > 0) {
                    updatedRadius = Math.max(snowballSettings.initialRadius, currentRadius - damage);
                    if (updatedRadius !== currentRadius) {
                        // Keep rollingTime consistent with the new (smaller) radius so growth resumes smoothly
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

        // Commit the resolved kinematic transform for physics and for the renderer to read directly
        rb.setNextKinematicTranslation(targetPos);
        rb.setNextKinematicRotation(_playerRotation);
        snowball.targetPosition.copy(targetPos);
        snowball.targetRotation.copy(_playerRotation);

        // While rolling on the ground (and not colliding), grow the ball over time up to its max radius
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
            useSnowballStore.getState().setRadius(updatedRadius);
        }

        if (!snowball.lastPosition) snowball.lastPosition = new THREE.Vector3();
        snowball.lastPosition.copy(targetPos);
    });
};

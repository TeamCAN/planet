import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef, type Character } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { useBiomeStore } from "@/features/biome/stores/useBiomeStore";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { World as RapierWorld, Ball } from "@dimforge/rapier3d-compat";
import { COLLISION_GROUPS } from "@/global/constants";

// Reused scratch vectors to avoid per-frame allocations
const _playerPos = new THREE.Vector3();
const _playerUp = new THREE.Vector3();
const _playerRotation = new THREE.Quaternion();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _upAlignRotation = new THREE.Quaternion();
const _horizontalOffset = new THREE.Vector3();
const _intendedPos = new THREE.Vector3();
const _downDirection = new THREE.Vector3();
const _searchOrigin = new THREE.Vector3();

let isCollidingObstacle = false;
let isCollidingRemotePlayer = false;
const _localPlayerRbHandle: number | null = null;

// Prevents repeated damage from the same sustained collision
let collisionCooldown = 0;

const _castDirection = new THREE.Vector3();
const _castOrigin = new THREE.Vector3();
const _targetOffset = new THREE.Vector3();
const _pullBack = new THREE.Vector3();
const _correctedPlayerPos = new THREE.Vector3();
const _growthDisplacement = new THREE.Vector3();
let _lastPlayerPos: THREE.Vector3 | null = null;

const MIN_GROWTH_SPEED = 0.01;
const MIN_GROWTH_DISTANCE = 0.001;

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
    let playerCtrl: Character | null = null;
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
        playerCtrl = ctrl;
        hasPlayer = true;
    });

    if (!hasPlayer) return;

    // 눈덩이 캐리어(부모) 그룹의 회전은 지면 up-벡터 정렬만 담당한다.
    // 플레이어의 스티어링 요(yaw)까지 그대로 복사하면, 실제로 구르지 않는데도
    // (예: 장애물에 막혀 정지한 상태에서 방향키만 누를 때) 눈덩이 전체가 같이 돌아버린다.
    // 실제 시각적 스핀은 이동량 기반으로 계산되는 rollQuat(자식 메시)이 전담한다.
    _upAlignRotation.setFromUnitVectors(_worldUp, _playerUp);

    // 되돌리기(pull-back) 보정은 플레이어가 이번 프레임에 실제로 전진한 거리 이상 넘지 않도록 제한한다.
    // (회전만 하고 위치는 그대로인 경우까지 끌어당기면, 장애물에 낀 채로 방향을 바꿀 때
    //  고정된 접촉점을 중심으로 플레이어가 공전하듯 끌려다니는 현상이 생긴다)
    const playerFrameMoveDist = _lastPlayerPos ? _playerPos.distanceTo(_lastPlayerPos) : 0;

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
                    0,
                    distance,
                    false,
                    undefined,
                    SNOWBALL_VS_OBSTACLE
                );

                if (hit) {
                    // 눈덩이가 장애물에 막혀 의도한 거리만큼 못 갔다면, 플레이어도 같은 만큼
                    // 뒤로 당겨서 눈덩이와 위치가 벌어지지 않도록 동기화한다. (_castDirection이
                    // 아래에서 스케일링되어 재사용되므로 pullBack은 먼저 계산해둔다)
                    const shortfall = Math.min(distance - hit.time_of_impact, playerFrameMoveDist);
                    if (playerCtrl && shortfall > 0.001) {
                        // _playerPos는 이번 프레임에 이미 계산된 목표 위치(ctrl.targetTranslation)이므로
                        // 여기서 초과분만 빼야 이번 프레임 이동량 전체를 지우지 않는다.
                        _pullBack.copy(_castDirection).multiplyScalar(shortfall);
                        _correctedPlayerPos.copy(_playerPos).sub(_pullBack);
                        playerCtrl.characterRigidBody.setNextKinematicTranslation(_correctedPlayerPos);
                        playerCtrl.targetTranslation = { x: _correctedPlayerPos.x, y: _correctedPlayerPos.y, z: _correctedPlayerPos.z };
                        _playerPos.copy(_correctedPlayerPos);
                    }

                    targetPos.copy(_castOrigin).add(_castDirection.multiplyScalar(hit.time_of_impact));
                }
            }
        }

        isCollidingObstacle = false;
        isCollidingRemotePlayer = false;

        // Check what the ball currently overlaps at its resolved position, ignoring itself and the local player
        rapierWorld.intersectionsWithShape(targetPos, _playerRotation, _intersectBall, (collider) => {
            if (collider.parent()?.handle === rb.handle) return true;
            if (collider.parent()?.handle === _localPlayerRbHandle) return true;

            const membership = (collider.collisionGroups() >> 16) & 0xffff;

            const obstacleGroup = (COLLISION_GROUPS.OBSTACLE >> 16) & 0xffff;
            const groundGroup = (COLLISION_GROUPS.GROUND >> 16) & 0xffff;
            const remotePlayerGroup = (COLLISION_GROUPS.REMOTE_PLAYER >> 16) & 0xffff;
            const remoteSnowballGroup = (COLLISION_GROUPS.REMOTE_SNOWBALL >> 16) & 0xffff;

            // 1. GROUND(지형)는 가파른 경사에서 장애물로 인식되는 것을 막기 위해 명시적으로 충돌 검사에서 제외
            if (membership & groundGroup) {
                return true;
            }

            // 2. 장애물(OBSTACLE)과 다른 플레이어(REMOTE_PLAYER, REMOTE_SNOWBALL 포함)를 별도로 분류한다.
            // (대쉬 중엔 REMOTE_PLAYER/REMOTE_SNOWBALL만 무시해야 하므로 하나로 합치지 않는다)
            // 조기 종료하지 않고 계속 순회해 둘 다 동시에 닿은 경우도 놓치지 않는다.
            if (membership & obstacleGroup) {
                isCollidingObstacle = true;
            }
            if (membership & (remotePlayerGroup | remoteSnowballGroup)) {
                isCollidingRemotePlayer = true;
            }

            return true;
        });

        const anyCollision = isCollidingObstacle || isCollidingRemotePlayer;

        let kineticEnergy = 0;
        let lastDamage = snowball.lastDamage;
        let updatedRadius = currentRadius;

        if (collisionCooldown > 0) {
            collisionCooldown -= delta;
        }

        if (anyCollision) {
            kineticEnergy = calcKineticEnergy(Math.abs(snowball.currentVelocity), currentRadius);

            const { isInvincible } = usePlayerStatsStore.getState();
            // 장애물 충돌은 무적(대쉬) 여부와 무관하게 항상 대미지 적용.
            // 원격 플레이어 충돌만 무적(대쉬) 중이면 무시한다.
            const shouldDamage = isCollidingObstacle || !isInvincible;
            if (shouldDamage && collisionCooldown <= 0) {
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
        rb.setNextKinematicRotation(_upAlignRotation);
        snowball.targetPosition.copy(targetPos);
        snowball.targetRotation.copy(_upAlignRotation);

        if (!anyCollision && snowball.lastPosition) {
            // 지면 높이 보정으로 생기는 수직 흔들림을 제외한 실제 구름 거리
            const rollingDistance = _growthDisplacement
                .copy(targetPos)
                .sub(snowball.lastPosition)
                .projectOnPlane(_playerUp)
                .length();
            const isActuallyRolling = Math.abs(snowball.currentVelocity) > MIN_GROWTH_SPEED
                && rollingDistance > MIN_GROWTH_DISTANCE;

            if (isOnGround && isActuallyRolling && useBiomeStore.getState().growthEnabled) {
                snowball.rollingTime += delta;
                updatedRadius = snowballSettings.initialRadius
                    + snowball.rollingTime * snowballSettings.growthFactor;
            }
        }

        snowball.isCollidingObstacle = isCollidingObstacle;
        snowball.isCollidingRemotePlayer = isCollidingRemotePlayer;
        snowball.kineticEnergy = kineticEnergy;
        snowball.lastDamage = lastDamage;
        if (updatedRadius !== currentRadius) {
            snowball.radius = updatedRadius;
            useSnowballStore.getState().setRadius(updatedRadius);
        }

        if (!snowball.lastPosition) snowball.lastPosition = new THREE.Vector3();
        snowball.lastPosition.copy(targetPos);
    });

    if (!_lastPlayerPos) _lastPlayerPos = new THREE.Vector3();
    _lastPlayerPos.copy(_playerPos);
};

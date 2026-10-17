import * as THREE from "three";
import { Ball, World as RapierWorld, type Collider } from "@dimforge/rapier3d-compat";
import type { Snowball } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { COLLISION_GROUPS } from "@/global/constants";
import { isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection } from '@/global/utils/cpuFrameProfiler';

const OBSTACLE_MEMBERSHIP = (COLLISION_GROUPS.OBSTACLE >>> 16) & 0xffff;
const REMOTE_SNOWBALL_MEMBERSHIP = (COLLISION_GROUPS.REMOTE_SNOWBALL >>> 16) & 0xffff;
const SNOWBALL_VS_RIG_BLOCKERS = (0x0004 << 16)
    | OBSTACLE_MEMBERSHIP
    | REMOTE_SNOWBALL_MEMBERSHIP;
// obstacleBreakMinScore를 넘긴 눈덩이는 소형 장애물을 부수고 지나간다. 이때는 리그 캐스트의
// 차단 대상에서 장애물을 빼서 "멈춤" 자체를 없앤다. 장애물 접촉 판정(파괴/점수 패널티)은
// updateSnowballSystem의 intersectionsWithShape가 따로 잡으므로 여기서 빠져도 유지된다.
const SNOWBALL_VS_RIG_BLOCKERS_BREAKTHROUGH = (0x0004 << 16)
    | REMOTE_SNOWBALL_MEMBERSHIP;
const MIN_DISTANCE = 0.001;
const CAST_MARGIN = 0.02;
const MAX_ARC_STEP = 0.04;

const _identityRotation = new THREE.Quaternion();
const _castDirection = new THREE.Vector3();
const _currentBallPosition = new THREE.Vector3();
const _previousArcPosition = new THREE.Vector3();
const _candidateArcPosition = new THREE.Vector3();
const _candidateForward = new THREE.Vector3();
const _candidatePlayerPosition = new THREE.Vector3();
const _ballOffset = new THREE.Vector3();
const _allowedMovement = new THREE.Vector3();
const _remainingMovement = new THREE.Vector3();
const _slideMovement = new THREE.Vector3();
const _slideStart = new THREE.Vector3();
const _slideEnd = new THREE.Vector3();
const _collisionNormal = new THREE.Vector3();

let _cachedRadius = -1;
let _castBall = new Ball(0.45);

export function canBreakThroughObstacles(snowball: Snowball): boolean {
    return snowball.score >= snowballSettings.obstacleBreakMinScore;
}

function getCastBall(radius: number): Ball {
    if (Math.abs(radius - _cachedRadius) > 0.001) {
        _castBall = new Ball(Math.max(radius * 0.9, radius - snowballSettings.collisionMargin));
        _cachedRadius = radius;
    }
    return _castBall;
}

function castObstacle(
    rapierWorld: RapierWorld,
    from: THREE.Vector3,
    to: THREE.Vector3,
    radius: number,
    blockers: number,
) {
    _castDirection.copy(to).sub(from);
    const distance = _castDirection.length();
    if (distance <= MIN_DISTANCE) return null;

    _castDirection.divideScalar(distance);
    const profiling = isCpuFrameProfilerActive();
    const startedAt = profiling ? performance.now() : 0;
    const hit = rapierWorld.castShape(
        from,
        _identityRotation,
        _castDirection,
        getCastBall(radius),
        0,
        distance,
        false,
        undefined,
        blockers,
    );
    if (profiling) {
        recordCpuSection('Rig shape casts', performance.now() - startedAt);
        recordCpuCounter('Rig casts', 1);
        if (hit) recordCpuCounter('Rig hits', 1);
    }
    return hit;
}

function getBallPositionForPose(
    playerPosition: THREE.Vector3,
    playerForward: THREE.Vector3,
    followDistance: number,
    radialDistance: number,
    target: THREE.Vector3,
): THREE.Vector3 {
    _ballOffset.copy(playerForward).multiplyScalar(followDistance);
    target.copy(playerPosition).add(_ballOffset);

    if (radialDistance > MIN_DISTANCE && target.lengthSq() > MIN_DISTANCE * MIN_DISTANCE) {
        target.setLength(radialDistance);
    }
    return target;
}

function getCurrentBallPosition(
    snowball: Snowball,
    playerPosition: THREE.Vector3,
    playerForward: THREE.Vector3,
    target: THREE.Vector3,
): THREE.Vector3 {
    if (snowball.lastPosition) return target.copy(snowball.lastPosition);

    return getBallPositionForPose(
        playerPosition,
        playerForward,
        snowballSettings.pushOffset + snowball.radius,
        playerPosition.length() + snowball.radius,
        target,
    );
}

function registerRigCollision(
    snowball: Snowball,
    collider: Collider,
    impactSpeed: number,
    canDamage: boolean,
): void {
    const isObstacle = ((collider.collisionGroups() >>> 16) & OBSTACLE_MEMBERSHIP) !== 0;
    if (isObstacle) {
        snowball.rigObstacleCollisionThisFrame = true;
        snowball.obstacleHitHandles.add(collider.handle);
    } else {
        snowball.rigRemoteCollisionThisFrame = true;
    }
    if (!canDamage) return;
    snowball.rigImpactSpeed = Math.max(snowball.rigImpactSpeed, impactSpeed);
    if (isObstacle) snowball.rigDamageCollisionThisFrame = true;
}

export function resolveSnowPushRigYaw(
    rapierWorld: RapierWorld,
    snowball: Snowball,
    playerPosition: THREE.Vector3,
    playerUp: THREE.Vector3,
    playerForward: THREE.Vector3,
    requestedYaw: number,
): number {
    if (Math.abs(requestedYaw) <= 0.000001) return 0;

    const blockers = canBreakThroughObstacles(snowball)
        ? SNOWBALL_VS_RIG_BLOCKERS_BREAKTHROUGH
        : SNOWBALL_VS_RIG_BLOCKERS;
    const followDistance = snowballSettings.pushOffset + snowball.radius;
    getCurrentBallPosition(snowball, playerPosition, playerForward, _currentBallPosition);
    _previousArcPosition.copy(_currentBallPosition);
    const radialDistance = _currentBallPosition.length();
    const segments = Math.max(1, Math.ceil(Math.abs(requestedYaw) / MAX_ARC_STEP));

    for (let index = 1; index <= segments; index += 1) {
        const segmentEndYaw = requestedYaw * index / segments;
        _candidateForward
            .copy(playerForward)
            .applyAxisAngle(playerUp, segmentEndYaw)
            .projectOnPlane(playerUp)
            .normalize();
        getBallPositionForPose(
            playerPosition,
            _candidateForward,
            followDistance,
            radialDistance,
            _candidateArcPosition,
        );

        const hit = castObstacle(
            rapierWorld,
            _previousArcPosition,
            _candidateArcPosition,
            snowball.radius,
            blockers,
        );
        if (hit) {
            const segmentDistance = _previousArcPosition.distanceTo(_candidateArcPosition);
            const safeFraction = segmentDistance > MIN_DISTANCE
                ? THREE.MathUtils.clamp((hit.time_of_impact - CAST_MARGIN) / segmentDistance, 0, 1)
                : 0;
            const previousYaw = requestedYaw * (index - 1) / segments;
            const allowedYaw = THREE.MathUtils.lerp(previousYaw, segmentEndYaw, safeFraction);
            registerRigCollision(
                snowball,
                hit.collider,
                0,
                false,
            );
            return allowedYaw;
        }

        _previousArcPosition.copy(_candidateArcPosition);
    }

    return requestedYaw;
}

export function resolveSnowPushRigMovement(
    rapierWorld: RapierWorld,
    snowball: Snowball,
    playerPosition: THREE.Vector3,
    playerForward: THREE.Vector3,
    requestedMovement: THREE.Vector3,
    delta: number,
): THREE.Vector3 {
    _allowedMovement.copy(requestedMovement);
    if (requestedMovement.lengthSq() <= MIN_DISTANCE * MIN_DISTANCE) return _allowedMovement;

    const blockers = canBreakThroughObstacles(snowball)
        ? SNOWBALL_VS_RIG_BLOCKERS_BREAKTHROUGH
        : SNOWBALL_VS_RIG_BLOCKERS;
    const followDistance = snowballSettings.pushOffset + snowball.radius;
    const radialDistance = snowball.lastPosition
        ? snowball.lastPosition.length()
        : playerPosition.length() + snowball.radius;
    getBallPositionForPose(
        playerPosition,
        playerForward,
        followDistance,
        radialDistance,
        _currentBallPosition,
    );
    _candidatePlayerPosition.copy(playerPosition).add(requestedMovement);
    getBallPositionForPose(
        _candidatePlayerPosition,
        playerForward,
        followDistance,
        radialDistance,
        _candidateArcPosition,
    );

    const hit = castObstacle(
        rapierWorld,
        _currentBallPosition,
        _candidateArcPosition,
        snowball.radius,
        blockers,
    );
    if (!hit) return _allowedMovement;

    const ballDistance = _currentBallPosition.distanceTo(_candidateArcPosition);
    const allowedFraction = ballDistance > MIN_DISTANCE
        ? THREE.MathUtils.clamp((hit.time_of_impact - CAST_MARGIN) / ballDistance, 0, 1)
        : 0;
    _allowedMovement.multiplyScalar(allowedFraction);
    _remainingMovement.copy(requestedMovement).multiplyScalar(1 - allowedFraction);
    _collisionNormal.set(hit.normal2.x, hit.normal2.y, hit.normal2.z).normalize();
    _slideMovement.copy(_remainingMovement).projectOnPlane(_collisionNormal);

    if (_slideMovement.lengthSq() > MIN_DISTANCE * MIN_DISTANCE) {
        _slideStart
            .copy(_currentBallPosition)
            .lerp(_candidateArcPosition, allowedFraction);
        _candidatePlayerPosition.copy(playerPosition).add(_allowedMovement).add(_slideMovement);
        getBallPositionForPose(
            _candidatePlayerPosition,
            playerForward,
            followDistance,
            radialDistance,
            _slideEnd,
        );
        const slideHit = castObstacle(
            rapierWorld,
            _slideStart,
            _slideEnd,
            snowball.radius,
            blockers,
        );

        if (slideHit) {
            if (((slideHit.collider.collisionGroups() >>> 16) & OBSTACLE_MEMBERSHIP) !== 0) {
                snowball.obstacleHitHandles.add(slideHit.collider.handle);
            }
            const slideDistance = _slideStart.distanceTo(_slideEnd);
            const slideFraction = slideDistance > MIN_DISTANCE
                ? THREE.MathUtils.clamp((slideHit.time_of_impact - CAST_MARGIN) / slideDistance, 0, 1)
                : 0;
            _allowedMovement.addScaledVector(_slideMovement, slideFraction);
        } else {
            _allowedMovement.add(_slideMovement);
        }
    }

    const rejectedDistance = requestedMovement.distanceTo(_allowedMovement);
    registerRigCollision(snowball, hit.collider, rejectedDistance / Math.max(delta, 0.001), true);
    return _allowedMovement;
}

import type { World } from "koota";
import * as THREE from "three";
import { Ball, World as RapierWorld } from "@dimforge/rapier3d-compat";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef, type Character } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { isSnowDashAttackActive } from "@/core/systems/updateSnowPlayerMovement";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useBiomeStore } from "@/features/biome/stores/useBiomeStore";
import { probeSnowballGround } from "@/features/snowball/utils/probeSnowballGround";
import { COLLISION_GROUPS } from "@/global/constants";
import { remoteInterpolatedPositions, remoteInterpolatedSnowballPositions, remoteNetworkSnowballs } from "@/features/player/remotePlayerRegistry";
import { calcImpactHillDropScore, calcMassRatioFactor } from "@/features/snowball/utils/calcRemoteHitDamage";
import { snowballsOverlap } from "@/features/snowball/utils/snowballContact";
import { getHitCooldownRemainingMs } from "@/features/snowball/stores/useHitCooldownStore";
import { useBrokenObstacleStore } from "@/features/planet/objects/stores/useBrokenObstacleStore";
import { getObstacleIdByColliderHandle } from "@/features/planet/objects/rendering/obstacleColliderRegistry";
import { isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection } from '@/global/utils/cpuFrameProfiler';
import {
    calculateSnowballScoreValue,
    MIN_SNOWBALL_SCORE,
} from "@/features/snowball/score";

const _playerPos = new THREE.Vector3();
const _playerUp = new THREE.Vector3();
const _playerForward = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _upAlignRotation = new THREE.Quaternion();
const _horizontalAnchor = new THREE.Vector3();
const _anchorUp = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _surfacePosition = new THREE.Vector3();
const _growthDisplacement = new THREE.Vector3();
const _horizontalDisplacement = new THREE.Vector3();
const _contactDirection = new THREE.Vector3();

const MIN_GROWTH_SPEED = 0.01;
const SELF_DAMAGE_FLOOR_SCORE = MIN_SNOWBALL_SCORE + 1;
const MIN_GROWTH_DISTANCE = 0.001;

let collisionCooldown = 0;
let _cachedRadius = -1;
let _intersectBall = new Ball(0.475);
const activeAttackContacts = new Set<string>();
const lastAttackAt = new Map<string, number>();
let attackSequence = 0;
let impactHillSequence = 0;

function calcKineticEnergy(velocity: number, currentRadius: number): number {
    const mass = currentRadius ** 3;
    return 0.5 * mass * velocity * velocity;
}

function membershipOf(collisionGroups: number): number {
    return (collisionGroups >> 16) & 0xffff;
}

const OBSTACLE_MEMBERSHIP = membershipOf(COLLISION_GROUPS.OBSTACLE);
const GROUND_MEMBERSHIP = membershipOf(COLLISION_GROUPS.GROUND);
const REMOTE_PLAYER_MEMBERSHIP = membershipOf(COLLISION_GROUPS.REMOTE_PLAYER);
const REMOTE_SNOWBALL_MEMBERSHIP = membershipOf(COLLISION_GROUPS.REMOTE_SNOWBALL);

export const updateSnowballSystem = (world: World, rapierWorld: RapierWorld, delta: number) => {
    let hasPlayer = false;
    let playerCharacter: Character | null = null;
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        playerCharacter = ctrl;
        const playerPosition = ctrl.targetTranslation ?? ctrl.position;
        _playerPos.set(playerPosition.x, playerPosition.y, playerPosition.z);
        _playerUp.copy(ctrl.up);
        _playerForward.copy(ctrl.planarForward).projectOnPlane(_playerUp).normalize();
        hasPlayer = true;
    });
    if (!hasPlayer) return;

    world.query(SnowballRef).updateEach(([snowball]) => {
        const rigidBody = snowball.rigidBody;
        if (!rigidBody) {
            snowball.obstacleHitHandles.clear();
            return;
        }

        const snowballStore = useSnowballStore.getState();
        const scoreReward = snowballStore.consumeScoreReward();
        if (scoreReward > 0) {
            snowball.setScore(snowball.score + scoreReward);
            snowballStore.setScore(snowball.score);
        }

        const currentScore = snowball.score;
        const currentRadius = snowball.radius;
        if (Math.abs(currentRadius - _cachedRadius) > 0.001) {
            _intersectBall = new Ball(currentRadius + snowballSettings.collisionMargin);
            _cachedRadius = currentRadius;
        }

        const followDistance = snowballSettings.pushOffset + currentRadius;
        _horizontalAnchor
            .copy(_playerPos)
            .addScaledVector(_playerForward, followDistance);
        _anchorUp.copy(_horizontalAnchor).normalize();
        if (_anchorUp.lengthSq() < 0.000001) _anchorUp.copy(_playerUp);

        const hasGround = probeSnowballGround(
            rapierWorld,
            _horizontalAnchor,
            _playerUp,
            currentRadius,
            _surfacePosition,
            rigidBody,
        );
        const previousRadialDistance = snowball.lastPosition
            ? snowball.lastPosition.length()
            : _horizontalAnchor.length();
        let isGrounded = false;

        if (!snowball.lastPosition) {
            if (hasGround) {
                _targetPos.copy(_surfacePosition);
                isGrounded = true;
            } else {
                _targetPos.copy(_horizontalAnchor).setLength(previousRadialDistance);
                snowball.airVerticalVelocity = 0;
            }
        } else if (snowball.isAirborne) {
            snowball.airVerticalVelocity -= snowballSettings.airGravity * delta;
            const nextRadialDistance = previousRadialDistance
                + snowball.airVerticalVelocity * delta;

            if (hasGround && nextRadialDistance <= _surfacePosition.length()) {
                _targetPos.copy(_surfacePosition);
                snowball.airVerticalVelocity = 0;
                isGrounded = true;
            } else {
                _targetPos.copy(_horizontalAnchor).setLength(nextRadialDistance);
            }
        } else if (hasGround) {
            const heightDelta = _surfacePosition.length() - previousRadialDistance;
            const horizontalDistance = _horizontalDisplacement
                .copy(_horizontalAnchor)
                .sub(snowball.lastPosition)
                .projectOnPlane(_anchorUp)
                .length();
            const maxGroundSnap = snowballSettings.groundSnapBase + horizontalDistance;

            if (heightDelta >= -maxGroundSnap) {
                _targetPos.copy(_surfacePosition);
                snowball.airVerticalVelocity = 0;
                isGrounded = true;
            } else {
                // 큰 내리막에서는 수평 리그를 유지한 채 높이 축만 낙하 상태로 전환
                _targetPos.copy(_horizontalAnchor).setLength(previousRadialDistance);
                snowball.airVerticalVelocity = 0;
            }
        } else {
            _targetPos.copy(_horizontalAnchor).setLength(previousRadialDistance);
            snowball.airVerticalVelocity = 0;
        }

        const breaksObstacles = currentScore >= snowballSettings.obstacleBreakMinScore;
        let isCollidingObstacle = snowball.rigObstacleCollisionThisFrame;
        let isDamageCollision = snowball.rigDamageCollisionThisFrame;
        let isCollidingRemotePlayer = snowball.rigRemoteCollisionThisFrame;
        const contactedPeers = new Set<string>();
        const frontalPeers = new Map<string, { x: number; y: number; z: number }>();
        const registerRemoteContact = (peerId: string, fallback: { x: number; y: number; z: number }) => {
            if (remoteNetworkSnowballs.get(peerId)?.isInvulnerable === true) return;
            isCollidingRemotePlayer = true;
            contactedPeers.add(peerId);
            const target = remoteInterpolatedPositions.get(peerId) ?? fallback;
            _contactDirection.set(target.x, target.y, target.z).sub(_playerPos).projectOnPlane(_anchorUp);
            if (_playerForward.dot(_contactDirection) <= 0) return;
            _contactDirection.normalize();
            frontalPeers.set(peerId, {
                x: _contactDirection.x,
                y: _contactDirection.y,
                z: _contactDirection.z,
            });
        };
        _upAlignRotation.setFromUnitVectors(_worldUp, _anchorUp);
        const profiling = isCpuFrameProfilerActive();
        const overlapStartedAt = profiling ? performance.now() : 0;
        rapierWorld.intersectionsWithShape(_targetPos, _upAlignRotation, _intersectBall, (collider) => {
            if (collider.parent()?.handle === rigidBody.handle) return true;

            const membership = membershipOf(collider.collisionGroups());
            if (membership & GROUND_MEMBERSHIP) return true;
            if (membership & OBSTACLE_MEMBERSHIP) {
                isCollidingObstacle = true;
                isDamageCollision = true;
                snowball.obstacleHitHandles.add(collider.handle);
            }
            if (membership & (REMOTE_PLAYER_MEMBERSHIP | REMOTE_SNOWBALL_MEMBERSHIP)) {
                const peerId = (collider.parent()?.userData as { peerId?: unknown } | undefined)?.peerId;
                if (typeof peerId === 'string' && peerId.length > 0) {
                    registerRemoteContact(peerId, collider.translation());
                }
            }
            return true;
        });
        for (const [peerId, remoteCenter] of remoteInterpolatedSnowballPositions) {
            const remote = remoteNetworkSnowballs.get(peerId);
            if (!remote || !Number.isFinite(remote.radius) || remote.radius <= 0) continue;
            if (snowballsOverlap(_targetPos, currentRadius, remoteCenter, remote.radius,
                snowballSettings.collisionMargin)) {
                registerRemoteContact(peerId, remoteCenter);
            }
        }
        if (profiling) {
            recordCpuSection('Snowball overlap', performance.now() - overlapStartedAt);
            if (isCollidingObstacle) recordCpuCounter('Obstacle contact frames', 1);
        }

        snowball.isAirborne = !isGrounded;

        const anyCollision = isCollidingObstacle || isCollidingRemotePlayer;
        const impactSpeed = Math.max(
            Math.abs(snowball.currentVelocity),
            snowball.rigImpactSpeed,
        );
        for (const peerId of activeAttackContacts) {
            if (!contactedPeers.has(peerId)) activeAttackContacts.delete(peerId);
        }
        let dashClashDraw = false;
        if (isSnowDashAttackActive() && impactSpeed >= snowballSettings.minCollisionDamageSpeed) {
            const localPlayerId = useNetworkStore.getState().playerId;
            for (const [peerId, direction] of frontalPeers) {
                if (activeAttackContacts.has(peerId)) continue;
                const now = Date.now();
                // 이 상대에게 확정 피격을 넣은 지 3초가 안 됐으면 서버가 어차피 거부한다.
                // 보내지도, lastAttackAt을 소모하지도 않는다.
                if (getHitCooldownRemainingMs(localPlayerId, peerId, now) > 0) continue;
                if (now - (lastAttackAt.get(peerId) ?? -Infinity) < snowballSettings.collisionCooldown * 1000) continue;
                activeAttackContacts.add(peerId);
                lastAttackAt.set(peerId, now);
                const remote = remoteNetworkSnowballs.get(peerId);
                if (remote?.isDashing === true) {
                    // 양쪽 모두 대시 — 질량비로 판정한다. 역할은 여전히 대시가 정하지만 둘 다
                    // 대시했으니 크기로 가른다. 양쪽이 같은 동기화 점수로 같은 결론을 낸다.
                    const remoteScore = remote.totalScore ?? currentScore;
                    const ratio = remoteScore > 0 ? currentScore / remoteScore : 1;
                    if (ratio < 1 / snowballSettings.dashClashDrawRatio) continue; // 상대가 가격자
                    if (ratio <= snowballSettings.dashClashDrawRatio) {
                        // 무승부: 양쪽 무피해, 각자 자기 몸을 상대 반대쪽으로 튕긴다.
                        dashClashDraw = true;
                        (playerCharacter as Character | null)?.knockbackVelocity.addScaledVector(
                            _contactDirection.set(direction.x, direction.y, direction.z),
                            -snowballSettings.dashClashKnockbackSpeed,
                        );
                        continue;
                    }
                }
                const impact = {
                    id: `${now}:${++attackSequence}`,
                    targetPeerId: peerId,
                    hitPosition: { x: _targetPos.x, y: _targetPos.y, z: _targetPos.z },
                    impactRadius: currentRadius,
                    impactSpeed,
                    wasDashing: true,
                    direction,
                    attackerScore: currentScore,
                };
                useNetworkStore.getState().syncSnowballImpact?.(impact);
            }
        }
        const hasDamageSpeed = impactSpeed >= snowballSettings.minCollisionDamageSpeed;
        let kineticEnergy = calcKineticEnergy(impactSpeed, currentRadius);
        let lastDamage = snowball.lastDamage;
        let updatedScore = currentScore;

        if (collisionCooldown > 0) collisionCooldown -= delta;

        if (anyCollision) {
            // 원격 충돌 자해는 대시로 들이받은 가격자에게만 붙는다. 대시 안 한 쪽(피격자, 진로에
            // 끼어든 쪽)은 자해 없음 — 피격 피해는 서버가 확정한 impact로 따로 받는다.
            const isPlayerAttackCollision = isCollidingRemotePlayer && isSnowDashAttackActive() && !dashClashDraw;
            const isObstacleDamage = isCollidingObstacle || isDamageCollision;
            if ((isObstacleDamage || isPlayerAttackCollision) && hasDamageSpeed && collisionCooldown <= 0) {
                // 공격 반동은 질량비 역수로 — 작은 쪽이 큰 쪽을 받으면 자기가 더 아프다.
                let recoilTargetScore = 0;
                if (!isObstacleDamage) {
                    for (const peerId of frontalPeers.keys()) {
                        recoilTargetScore = Math.max(recoilTargetScore, remoteNetworkSnowballs.get(peerId)?.totalScore ?? 0);
                    }
                }
                const massFactor = recoilTargetScore > 0 ? calcMassRatioFactor(recoilTargetScore, currentScore) : 1;
                const damage = currentScore * snowballSettings.attackerSelfDamageRatio * massFactor;

                if (damage > 0) {
                    // 자해로는 죽지 않는다. 사망은 전투(피격)와 환경으로만 온다.
                    updatedScore = currentScore > SELF_DAMAGE_FLOOR_SCORE
                        ? Math.max(SELF_DAMAGE_FLOOR_SCORE, currentScore - damage)
                        : currentScore;
                    const actualDamage = currentScore - updatedScore;
                    if (actualDamage > 0) {
                        lastDamage = actualDamage;
                        collisionCooldown = snowballSettings.collisionCooldown;
                        const network = useNetworkStore.getState();
                        const createdAt = Date.now();
                        network.requestSnowImpactHillCreate?.({
                            id: `${network.playerId || 'local'}:collision:${createdAt}:${++impactHillSequence}`,
                            position: { x: _targetPos.x, y: _targetPos.y, z: _targetPos.z },
                            sourceScore: calcImpactHillDropScore(actualDamage),
                            createdAt,
                        });
                    }
                }
            }
        } else if (snowball.isAirborne) {
            kineticEnergy = 0;
        }

        // 큰 눈덩이면 부딪힌 장애물을 부순다. 자해 점수 패널티는 위에서 이미 적용됐고,
        // 이동 차단·대시 종료는 아래에서 breaksObstacles 분기로 걷어낸다.
        if (breaksObstacles && snowball.obstacleHitHandles.size > 0) {
            const hitIds: string[] = [];
            for (const handle of snowball.obstacleHitHandles) {
                const obstacleId = getObstacleIdByColliderHandle(handle);
                if (obstacleId != null) hitIds.push(obstacleId);
            }
            const brokenIds = useBrokenObstacleStore.getState().breakObstacles(hitIds);
            if (brokenIds.length > 0) useNetworkStore.getState().syncObstacleBreak?.({ ids: brokenIds });
        }

        rigidBody.setNextKinematicTranslation(_targetPos);
        rigidBody.setNextKinematicRotation(_upAlignRotation);
        snowball.targetPosition.copy(_targetPos);
        snowball.targetRotation.copy(_upAlignRotation);

        if (!anyCollision && snowball.lastPosition && isGrounded) {
            const rollingDistance = _growthDisplacement
                .copy(_targetPos)
                .sub(snowball.lastPosition)
                .projectOnPlane(_anchorUp)
                .length();
            const isActuallyRolling = Math.abs(snowball.currentVelocity) > MIN_GROWTH_SPEED
                && rollingDistance > MIN_GROWTH_DISTANCE;

            if (isActuallyRolling && useBiomeStore.getState().growthEnabled) {
                const nextRadius = currentRadius + delta * snowballSettings.growthFactor;
                updatedScore = calculateSnowballScoreValue(nextRadius);
            }
        }

        // 파괴 가능한 구간에서는 소형 장애물이 멈춤을 만들지 않는다. 점수 패널티만 남기고
        // 이동 차단·대시 종료로 이어지는 플래그는 내리지 않는다(= 전달하지 않는다).
        snowball.isCollidingObstacle = breaksObstacles ? false : isCollidingObstacle;
        snowball.isCollidingRemotePlayer = isCollidingRemotePlayer;
        snowball.kineticEnergy = kineticEnergy;
        snowball.lastDamage = lastDamage;
        snowball.rigObstacleCollisionThisFrame = false;
        snowball.rigRemoteCollisionThisFrame = false;
        snowball.rigDamageCollisionThisFrame = false;
        snowball.rigImpactSpeed = 0;
        snowball.obstacleHitHandles.clear();

        if (updatedScore !== currentScore) {
            snowball.setScore(updatedScore);
            useSnowballStore.getState().setScore(snowball.score);
        }

        if (!snowball.lastPosition) snowball.lastPosition = new THREE.Vector3();
        snowball.lastPosition.copy(_targetPos);
    });
};

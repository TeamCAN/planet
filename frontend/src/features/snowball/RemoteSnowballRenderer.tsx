import { memo, useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier, RigidBody, RapierRigidBody, BallCollider } from '@react-three/rapier';
import { Ball, type Collider } from '@dimforge/rapier3d-compat';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { canPredictKnockback, markPredictedKnockback } from './systems/predictedKnockback';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { snowballSettings } from './constants';
import { getSharedNoisySnowballGeometry } from './utils/createNoisySnowballGeometry';
import {
    remoteInterpolatedPositions,
    remoteInterpolatedRotations,
    remoteNetworkSnowballs,
} from '@/features/player/remotePlayerRegistry';
import { PhysicsService } from '@/global/utils/PhysicsService';
import { COLLISION_GROUPS } from '@/global/constants';
import { useDissolveEntry } from '@/features/graphic/hooks/useDissolveEntry';
import { SnowballMaterial } from '@/features/graphic/materials/SnowballMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';

const _rDelta = new THREE.Vector3();
const _rAxis = new THREE.Vector3();
const _rLocalDir = new THREE.Vector3();
const _rParentInvQuat = new THREE.Quaternion();
const _rDeltaQ = new THREE.Quaternion();

const _offset = new THREE.Vector3();
const _playerUp = new THREE.Vector3();
const _intendedPos = new THREE.Vector3();
const _searchOrigin = new THREE.Vector3();
const _downDir = new THREE.Vector3();
const _targetOffset = new THREE.Vector3();
const _worldSnowballPos = new THREE.Vector3();
const _localSnowballPos = new THREE.Vector3();
const _snowballRot = new THREE.Quaternion();
const _invRot = new THREE.Quaternion();
const _rollPos = new THREE.Vector3();
const _rollBasisRot = new THREE.Quaternion();
const _attackForward = new THREE.Vector3();
const _contactDirection = new THREE.Vector3();
const _contactTarget = new THREE.Vector3();
const _sampledHitPos = new THREE.Vector3();
const _previousHitPos = new THREE.Vector3();
const _playerGroup = (COLLISION_GROUPS.PLAYER >>> 16) & 0xffff;
const _invulnerablePlayerGroup = (COLLISION_GROUPS.PLAYER_INVULNERABLE >>> 16) & 0xffff;
const _snowballGroup = (COLLISION_GROUPS.SNOWBALL >>> 16) & 0xffff;
interface RemoteSnowballRendererProps {
    ownerPeerId: string;
    snowballId: string;
    radius: number;
    isInvulnerable?: boolean;
    parented?: boolean;
}

// 동기화된 원격 눈덩이 렌더링
function RemoteSnowballRenderer({
    ownerPeerId,
    radius,
    isInvulnerable = false,
    parented = false,
}: RemoteSnowballRendererProps) {
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const rbRef = useRef<RapierRigidBody>(null);
    const visualRef = useRef<THREE.Group>(null);
    usePlanetLightBounceEntity(visualRef);
    const meshRef = useRef<THREE.Mesh>(null);
    const rollQuat = useRef(new THREE.Quaternion());
    const lastRollPosRef = useRef<THREE.Vector3 | null>(null);
    const hitBallRef = useRef<{ radius: number; ball: Ball } | null>(null);
    const predictedContactRef = useRef(false);
    const previousHitPosRef = useRef<THREE.Vector3 | null>(null);
    const colliderRef = useRef<Collider | null>(null);
    const colliderEnabledRef = useRef(true);
    const recoveryBallRef = useRef<{ radius: number; ball: Ball } | null>(null);
    const localIsInvulnerable = useSnowballStore(
        state => state.invulnerableUntil > Date.now(),
    );
    const [collisionSuppressed, setCollisionSuppressed] = useState(
        isInvulnerable || localIsInvulnerable,
    );
    const noisyGeometry = getSharedNoisySnowballGeometry();

    // Play a dissolve-in shader effect when this remote snowball first appears
    useDissolveEntry(visualRef, {
      duration: 3.0,
      freq: 4.0,
      edgeIntensity: 2.0,
    });

    useEffect(() => {
        if (!isInvulnerable && !localIsInvulnerable) return;
        colliderRef.current?.setEnabled(true);
        colliderRef.current?.setCollisionGroups(COLLISION_GROUPS.REMOTE_SNOWBALL_GHOST);
        colliderEnabledRef.current = false;
    }, [isInvulnerable, localIsInvulnerable]);

    useFrame(() => {
        const snowball = remoteNetworkSnowballs.get(ownerPeerId);
        if (!snowball) return;
        const liveRadius = snowball.radius;
        const playerPos = remoteInterpolatedPositions.get(ownerPeerId);
        const playerRot = remoteInterpolatedRotations.get(ownerPeerId);
        if (!playerPos || !playerRot) return;

        _playerUp.set(0, 1, 0).applyQuaternion(playerRot);

        if (snowball.position) {
            _worldSnowballPos.set(snowball.position.x, snowball.position.y, snowball.position.z);
        } else {
            // Fallback for legacy payloads that only sync radius.
            const zOffset = snowballSettings.pushOffset + liveRadius;
            _offset.set(0, 0, zOffset).applyQuaternion(playerRot);
            _intendedPos.copy(playerPos).add(_offset);

            _downDir.copy(_playerUp).negate();
            const searchHeight = liveRadius + 5;
            _searchOrigin.copy(_intendedPos).addScaledVector(_playerUp, searchHeight);

            const surfaceInfo = PhysicsService.getSurfaceInfo(
                rapierWorld,
                _searchOrigin,
                _downDir,
                searchHeight + 5,
                undefined,
                COLLISION_GROUPS.GROUND_RAY_FILTER,
            );

            if (surfaceInfo && surfaceInfo.timeOfImpact > 0.05) {
                _targetOffset.copy(_playerUp).multiplyScalar(liveRadius);
                _worldSnowballPos.copy(surfaceInfo.hitPoint).add(_targetOffset);
            } else if (lastRollPosRef.current) {
                _worldSnowballPos.copy(lastRollPosRef.current);
            } else {
                _targetOffset.copy(_playerUp).multiplyScalar(liveRadius);
                _worldSnowballPos.copy(_intendedPos).add(_targetOffset);
            }
        }

        if (snowball.rotation) {
            _snowballRot.set(snowball.rotation.x, snowball.rotation.y, snowball.rotation.z, snowball.rotation.w);
        } else {
            _snowballRot.copy(playerRot);
        }

        // 실제 충돌 판정용 물리 콜라이더 — 시각적 위치와 별개로 항상 월드 좌표로 갱신
        // (로컬 눈덩이의 intersectionsWithShape가 이걸 감지해야 상대 눈덩이에 부딪혀도 충돌 처리됨)
        if (rbRef.current) {
            rbRef.current.setNextKinematicTranslation(_worldSnowballPos);
            rbRef.current.setNextKinematicRotation(_snowballRot);
        }

        const collider = colliderRef.current;
        if (collider) {
            if (isInvulnerable || localIsInvulnerable) {
                collider.setEnabled(true);
                collider.setCollisionGroups(COLLISION_GROUPS.REMOTE_SNOWBALL_GHOST);
                colliderEnabledRef.current = false;
                if (!collisionSuppressed) setCollisionSuppressed(true);
            } else if (!colliderEnabledRef.current) {
                collider.setEnabled(true);
                collider.setCollisionGroups(COLLISION_GROUPS.REMOTE_SNOWBALL_GHOST);
                const recoveryRadius = liveRadius + 0.1;
                if (!recoveryBallRef.current || Math.abs(recoveryBallRef.current.radius - recoveryRadius) > 0.001) {
                    recoveryBallRef.current = { radius: recoveryRadius, ball: new Ball(recoveryRadius) };
                }

                let overlapsLocalBody = false;
                rapierWorld.intersectionsWithShape(
                    _worldSnowballPos,
                    _snowballRot,
                    recoveryBallRef.current.ball,
                    (otherCollider) => {
                        if (otherCollider.parent()?.handle === rbRef.current?.handle) return true;
                        const membership = (otherCollider.collisionGroups() >>> 16) & 0xffff;
                        if (
                            (membership & _playerGroup)
                            || (membership & _invulnerablePlayerGroup)
                            || (membership & _snowballGroup)
                        ) {
                            overlapsLocalBody = true;
                            return false;
                        }
                        return true;
                    },
                );

                if (!overlapsLocalBody) {
                    collider.setCollisionGroups(COLLISION_GROUPS.REMOTE_SNOWBALL);
                    colliderEnabledRef.current = true;
                    setCollisionSuppressed(false);
                }
            }
        }

        // visualRef 적용 — parented면 부모(player RigidBody) 로컬 좌표로 변환
        if (visualRef.current) {
            if (parented) {
                _invRot.copy(playerRot).conjugate();
                _localSnowballPos.copy(_worldSnowballPos).sub(playerPos).applyQuaternion(_invRot);
                visualRef.current.position.copy(_localSnowballPos);
                visualRef.current.quaternion.copy(_invRot).multiply(_snowballRot);
            } else {
                visualRef.current.position.copy(_worldSnowballPos);
                visualRef.current.quaternion.copy(_snowballRot);
            }
        }

        // 굴림 회전: 월드 이동량 기반
        if (meshRef.current) {
            meshRef.current.scale.setScalar(liveRadius);

            _rollPos.copy(_worldSnowballPos);
            _rollBasisRot.copy(_snowballRot);

            if (!lastRollPosRef.current) {
                lastRollPosRef.current = _rollPos.clone();
            } else {
                _rDelta.subVectors(_rollPos, lastRollPosRef.current);
                const dist = _rDelta.length();
                lastRollPosRef.current.copy(_rollPos);

                if (dist >= 0.001) {
                    _rDelta.divideScalar(dist);

                    _rParentInvQuat.copy(_rollBasisRot).conjugate();
                    _rLocalDir.copy(_rDelta).applyQuaternion(_rParentInvQuat);

                    _rAxis.set(_rLocalDir.z, 0, -_rLocalDir.x);
                    const axisLen = _rAxis.length();
                    if (axisLen >= 0.001) {
                        _rAxis.divideScalar(axisLen);
                        _rDeltaQ.setFromAxisAngle(_rAxis, dist / liveRadius);
                        rollQuat.current.premultiply(_rDeltaQ).normalize();
                        meshRef.current.quaternion.copy(rollQuat.current);
                    }
                }
            }
        }

        const previousHitPos = previousHitPosRef.current;
        const sweepDistance = previousHitPos?.distanceTo(_worldSnowballPos) ?? 0;
        const canSweep = previousHitPos !== null && sweepDistance > 0.001 && sweepDistance < 15;
        const sampleCount = canSweep
            ? Math.min(32, Math.ceil(sweepDistance / Math.max(0.2, liveRadius * 0.5)))
            : 0;
        if (previousHitPos) {
            _previousHitPos.copy(previousHitPos);
            previousHitPos.copy(_worldSnowballPos);
        }
        else previousHitPosRef.current = _worldSnowballPos.clone();
        if (!snowball.isDashing || localIsInvulnerable) {
            predictedContactRef.current = false;
            return;
        }
        if (!hitBallRef.current || Math.abs(hitBallRef.current.radius - liveRadius) > 0.001) {
            hitBallRef.current = { radius: liveRadius, ball: new Ball(liveRadius) };
        }
        let isOverlapping = false;
        for (let i = canSweep ? 1 : 0; i <= sampleCount; i++) {
            if (canSweep) _sampledHitPos.copy(_previousHitPos).lerp(_worldSnowballPos, i / sampleCount);
            else _sampledHitPos.copy(_worldSnowballPos);
            rapierWorld.intersectionsWithShape(_sampledHitPos, _snowballRot, hitBallRef.current.ball, (collider) => {
                if (collider.parent()?.handle === rbRef.current?.handle) return true;
                const membership = (collider.collisionGroups() >>> 16) & 0xffff;
                if ((membership & _playerGroup) || (membership & _snowballGroup)) {
                    const target = collider.translation();
                    _contactTarget.set(target.x, target.y, target.z);
                    isOverlapping = true;
                    return false;
                }
                return true;
            });
            if (isOverlapping) break;
        }
        _attackForward.set(0, 0, 1).applyQuaternion(playerRot).projectOnPlane(_playerUp);
        _contactDirection.copy(_contactTarget).sub(_sampledHitPos).projectOnPlane(_playerUp);
        if (!isOverlapping || _attackForward.dot(_contactDirection) <= 0) {
            predictedContactRef.current = false;
            return;
        }
        if (predictedContactRef.current) return;
        predictedContactRef.current = true;
        if (!canPredictKnockback(ownerPeerId)) return;
        kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
            _contactDirection.projectOnPlane(ctrl.up).normalize();
            if (_contactDirection.lengthSq() < 0.000001) return;
            ctrl.knockbackVelocity.addScaledVector(_contactDirection, snowballSettings.remoteHitKnockbackSpeed);
            markPredictedKnockback(ownerPeerId);
        });
    }, 2);

    return (
        <>
            {/* 물리 바디 — 시각적 그룹과 별개로 항상 월드 좌표로 위치시킴.
                sensor가 아닌 solid 콜라이더 — 로컬 플레이어 캐릭터 컨트롤러가 REMOTE_PLAYER 몸통과
                마찬가지로 이 콜라이더에도 물리적으로 막혀서 밀려나는(넉백) 느낌을 받도록 한다. */}
            <RigidBody ref={rbRef} type="kinematicPosition" colliders={false} userData={{ peerId: ownerPeerId }}>
                <BallCollider
                    ref={colliderRef}
                    args={[radius]}
                    collisionGroups={isInvulnerable || localIsInvulnerable || collisionSuppressed
                        ? COLLISION_GROUPS.REMOTE_SNOWBALL_GHOST
                        : COLLISION_GROUPS.REMOTE_SNOWBALL}
                />
            </RigidBody>

            <group ref={visualRef}>
                <mesh
                    ref={(mesh) => {
                        meshRef.current = mesh;
                        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                    }}
                    castShadow
                    receiveShadow
                    renderOrder={-1}
                    geometry={noisyGeometry}
                    dispose={null}
                >
                    <SnowballMaterial color="#b0e0ff" isInvulnerable={isInvulnerable} />
                </mesh>
            </group>
        </>
    );
}

// 눈덩이 형상이 바뀔 때만 물리 콜라이더 재생성
export default memo(RemoteSnowballRenderer, (prev, next) => (
    prev.snowballId === next.snowballId &&
    prev.ownerPeerId === next.ownerPeerId &&
    prev.radius === next.radius &&
    prev.isInvulnerable === next.isInvulnerable &&
    prev.parented === next.parented
));

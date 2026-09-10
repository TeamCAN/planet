import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier, RigidBody, RapierRigidBody, BallCollider } from '@react-three/rapier';
import { Ball } from '@react-three/rapier/node_modules/@dimforge/rapier3d-compat';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { SnowballHit } from '@/core/events/SnowballHit';
import { snowballSettings } from './constants';
import type { SnowballSyncPayload } from '@/features/network/types';
import type { Entity } from 'koota';
import { createNoisySnowballGeometry } from './utils/createNoisySnowballGeometry';
import { remoteInterpolatedPositions, remoteInterpolatedRotations } from '@/features/player/remotePlayerRegistry';
import { PhysicsService } from '@/global/utils/PhysicsService';
import { COLLISION_GROUPS } from '@/global/constants';
import { useDissolveEntry } from '@/features/graphic/hooks/useDissolveEntry';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';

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

const _playerGroup = (COLLISION_GROUPS.PLAYER >> 16) & 0xffff;
const _snowballGroup = (COLLISION_GROUPS.SNOWBALL >> 16) & 0xffff;

// Shallow equality check used by memo() to skip re-renders when position is unchanged
const sameVec3 = (
    a?: { x: number; y: number; z: number },
    b?: { x: number; y: number; z: number },
) => (
    a?.x === b?.x &&
    a?.y === b?.y &&
    a?.z === b?.z
);

// Shallow equality check used by memo() to skip re-renders when rotation is unchanged
const sameQuat = (
    a?: { x: number; y: number; z: number; w: number },
    b?: { x: number; y: number; z: number; w: number },
) => (
    a?.x === b?.x &&
    a?.y === b?.y &&
    a?.z === b?.z &&
    a?.w === b?.w
);

interface RemoteSnowballRendererProps {
    snowball: SnowballSyncPayload;
    parented?: boolean;
}

// Renders another peer's snowball from synced network data and locally detects
// overlap with the local player to raise a SnowballHit event.
function RemoteSnowballRenderer({ snowball, parented = false }: RemoteSnowballRendererProps) {
    const { ownerPeerId, radius } = snowball;
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const rbRef = useRef<RapierRigidBody>(null);
    const visualRef = useRef<THREE.Group>(null);
    usePlanetLightBounceEntity(visualRef);
    const meshRef = useRef<THREE.Mesh>(null);
    const rollQuat = useRef(new THREE.Quaternion());
    const lastRollPosRef = useRef<THREE.Vector3 | null>(null);
    const isOverlappingLocalPlayerRef = useRef(false);
    const noisyGeometry = useMemo(() => createNoisySnowballGeometry(), []);
    // 피격 판정용 캐스트 셰이프 — radius가 바뀔 때만 다시 만든다 (인스턴스별 캐시,
    // 원격 플레이어가 여러 명이어도 서로의 반지름이 섞이지 않도록 모듈 스코프에 두지 않는다)
    const hitBallRef = useRef<{ radius: number; ball: Ball } | null>(null);
    // 공격자 접근 속도 추정 — snowball.position은 네트워크 틱 간격으로만 갱신되므로(렌더 프레임마다
    // 값이 바뀌지 않음), 렌더 프레임 델타로 나누면 튀는 값이 나온다. 대신 "실제로 값이 바뀐 두
    // 시점"의 실제 경과 시간(wall clock)으로 나눠 네트워크 틱 레이트와 무관하게 안정적으로 구한다.
    const lastNetPosRef = useRef<THREE.Vector3 | null>(null);
    const lastNetChangeTimeRef = useRef(0);
    const estimatedSpeedRef = useRef(0);

    // Play a dissolve-in shader effect when this remote snowball first appears
    useDissolveEntry(visualRef, {
      duration: 3.0,
      freq: 4.0,
      edgeColor: '#7cf3ff',
      edgeIntensity: 2.0,
    });

    useFrame(() => {
        const playerPos = remoteInterpolatedPositions.get(ownerPeerId);
        const playerRot = remoteInterpolatedRotations.get(ownerPeerId);
        if (!playerPos || !playerRot) return;

        _playerUp.set(0, 1, 0).applyQuaternion(playerRot);

        if (snowball.position) {
            _worldSnowballPos.set(snowball.position.x, snowball.position.y, snowball.position.z);
        } else {
            // Fallback for legacy payloads that only sync radius.
            const zOffset = snowballSettings.pushOffset + radius;
            _offset.set(0, 0, zOffset).applyQuaternion(playerRot);
            _intendedPos.copy(playerPos).add(_offset);

            _downDir.copy(_playerUp).negate();
            const searchHeight = radius + 5;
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
                _targetOffset.copy(_playerUp).multiplyScalar(radius);
                _worldSnowballPos.copy(surfaceInfo.hitPoint).add(_targetOffset);
            } else if (lastRollPosRef.current) {
                _worldSnowballPos.copy(lastRollPosRef.current);
            } else {
                _targetOffset.copy(_playerUp).multiplyScalar(radius);
                _worldSnowballPos.copy(_intendedPos).add(_targetOffset);
            }
        }

        if (snowball.rotation) {
            _snowballRot.set(snowball.rotation.x, snowball.rotation.y, snowball.rotation.z, snowball.rotation.w);
        } else {
            _snowballRot.copy(playerRot);
        }

        // 공격자 접근 속도 추정 — snowball.velocity가 이제 네트워크로 직접 전송되므로 정상적으로는
        // 이 추정치를 쓸 일이 없다. 그 필드가 없는 구버전/테스트 더미 페이로드에 대한 폴백으로만
        // 유지한다. 실제로 위치가 바뀐 순간에만 "이전 위치"와 "그때부터 지금까지 경과한 실제
        // 시간"으로 계산해서, 네트워크 틱 사이 프레임(위치가 그대로인 프레임)에서 델타가 0이 되어
        // 값이 튀는 걸 막는다.
        if (snowball.velocity === undefined) {
            if (!lastNetPosRef.current) {
                lastNetPosRef.current = _worldSnowballPos.clone();
                lastNetChangeTimeRef.current = performance.now();
            } else if (lastNetPosRef.current.distanceToSquared(_worldSnowballPos) > 0.0004) {
                const now = performance.now();
                const elapsed = (now - lastNetChangeTimeRef.current) / 1000;
                if (elapsed > 0.001) {
                    estimatedSpeedRef.current = lastNetPosRef.current.distanceTo(_worldSnowballPos) / elapsed;
                }
                lastNetPosRef.current.copy(_worldSnowballPos);
                lastNetChangeTimeRef.current = now;
            }
        }

        // 실제 충돌 판정용 물리 콜라이더 — 시각적 위치와 별개로 항상 월드 좌표로 갱신
        // (로컬 눈덩이의 intersectionsWithShape가 이걸 감지해야 상대 눈덩이에 부딪혀도 충돌 처리됨)
        if (rbRef.current) {
            rbRef.current.setNextKinematicTranslation(_worldSnowballPos);
            rbRef.current.setNextKinematicRotation(_snowballRot);
        }

        // visualRef 적용 — parented면 부모(player RigidBody) 로컬 좌표로 변환
        if (visualRef.current) {
            if (parented) {
                _invRot.copy(playerRot).conjugate();
                _localSnowballPos.copy(_worldSnowballPos).sub(playerPos).applyQuaternion(_invRot);
                visualRef.current.position.copy(_localSnowballPos);
                visualRef.current.quaternion.identity();
            } else {
                visualRef.current.position.copy(_worldSnowballPos);
                visualRef.current.quaternion.copy(_snowballRot);
            }
        }

        // 굴림 회전: 월드 이동량 기반
        if (meshRef.current) {
            meshRef.current.scale.setScalar(radius);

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
                        _rDeltaQ.setFromAxisAngle(_rAxis, dist / radius);
                        rollQuat.current.premultiply(_rDeltaQ).normalize();
                        meshRef.current.quaternion.copy(rollQuat.current);
                    }
                }
            }
        }

        // Look up the local player's current entity to target the hit event at
        let localPlayerEntity: Entity | null = null;
        kootaWorld.query(IsPlayer, CharacterRef).updateEach(([], entity) => {
            localPlayerEntity = entity;
        });

        if (!localPlayerEntity) return;

        // 피격 판정용 캐스트 셰이프를 radius가 바뀔 때만 재생성
        if (!hitBallRef.current || Math.abs(hitBallRef.current.radius - radius) > 0.001) {
            hitBallRef.current = { radius, ball: new Ball(radius) };
        }

        // 실제 Rapier 콜라이더끼리의 겹침을 직접 쿼리한다 — 로컬 플레이어의 몸(PLAYER)이나
        // 눈덩이(SNOWBALL) 콜라이더 중 하나라도 겹치면 피격으로 인정한다.
        // (updateSnowballSystem.ts가 반대 방향에서 쓰는 것과 동일한 intersectionsWithShape 패턴)
        let isOverlapping = false;
        rapierWorld.intersectionsWithShape(_worldSnowballPos, _snowballRot, hitBallRef.current.ball, (collider) => {
            if (collider.parent()?.handle === rbRef.current?.handle) return true;

            const membership = (collider.collisionGroups() >> 16) & 0xffff;
            if ((membership & _playerGroup) || (membership & _snowballGroup)) {
                isOverlapping = true;
                return false;
            }

            return true;
        });

        // gated by a "was already overlapping" flag so a single collision only spawns one SnowballHit event
        if (!isOverlapping) {
            isOverlappingLocalPlayerRef.current = false;
            return;
        }

        if (isOverlappingLocalPlayerRef.current) return;
        isOverlappingLocalPlayerRef.current = true;

        // Emit a hit event to be picked up by the defensive-hit processing system
        kootaWorld.spawn(
            SnowballHit({
                ownerEntity: null,
                targetEntity: localPlayerEntity,
                hitPosition: { x: _worldSnowballPos.x, y: _worldSnowballPos.y, z: _worldSnowballPos.z },
                impactRadius: radius,
                impactSpeed: snowball.velocity ?? estimatedSpeedRef.current,
                wasDashing: snowball.isDashing ?? false,
                timestamp: Date.now(),
                ownerProcessed: true,
                targetProcessed: false,
            }),
        );
    }, 2);

    return (
        <>
            {/* 물리 바디 — 시각적 그룹과 별개로 항상 월드 좌표로 위치시킴.
                sensor가 아닌 solid 콜라이더 — 로컬 플레이어 캐릭터 컨트롤러가 REMOTE_PLAYER 몸통과
                마찬가지로 이 콜라이더에도 물리적으로 막혀서 밀려나는(넉백) 느낌을 받도록 한다. */}
            <RigidBody ref={rbRef} type="kinematicPosition" colliders={false}>
                <BallCollider args={[radius]} collisionGroups={COLLISION_GROUPS.REMOTE_SNOWBALL} />
            </RigidBody>

            <group ref={visualRef}>
                <mesh ref={meshRef} castShadow receiveShadow geometry={noisyGeometry}>
                    <StandardNodeMaterial color="#b0e0ff" roughness={0.8} />
                </mesh>
            </group>
        </>
    );
}

// Custom equality: only re-render when the synced payload's identity/transform actually changed
export default memo(RemoteSnowballRenderer, (prev, next) => (
    prev.snowball.snowballId === next.snowball.snowballId &&
    prev.snowball.ownerPeerId === next.snowball.ownerPeerId &&
    prev.snowball.radius === next.snowball.radius &&
    prev.snowball.velocity === next.snowball.velocity &&
    prev.snowball.isDashing === next.snowball.isDashing &&
    prev.parented === next.parented &&
    sameVec3(prev.snowball.position, next.snowball.position) &&
    sameQuat(prev.snowball.rotation, next.snowball.rotation)
));

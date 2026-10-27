import { memo, useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier, RigidBody, RapierRigidBody, BallCollider } from '@react-three/rapier';
import { Ball, type Collider } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { snowballSettings } from './constants';
import { probeSnowballGround } from './utils/probeSnowballGround';
import { GroundProbeCache } from './utils/GroundProbeCache';
import { getSharedNoisySnowballGeometry } from './utils/createNoisySnowballGeometry';
import {
    remoteInterpolatedPositions,
    remoteInterpolatedRotations,
    remoteInterpolatedSnowballPositions,
    remoteNetworkSnowballs,
} from '@/features/player/remotePlayerRegistry';
import { COLLISION_GROUPS } from '@/global/constants';
import { useDissolveEntry } from '@/features/graphic/hooks/useDissolveEntry';
import { SnowballMaterial } from '@/features/graphic/materials/SnowballMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import { useHitCooldownRemaining } from '@/features/snowball/stores/useHitCooldownStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

const _rDelta = new THREE.Vector3();
const _rAxis = new THREE.Vector3();
const _rLocalDir = new THREE.Vector3();
const _rParentInvQuat = new THREE.Quaternion();
const _rDeltaQ = new THREE.Quaternion();

const _offset = new THREE.Vector3();
const _playerUp = new THREE.Vector3();
const _intendedPos = new THREE.Vector3();
const _surfacePosition = new THREE.Vector3();
const _worldSnowballPos = new THREE.Vector3();
const _localSnowballPos = new THREE.Vector3();
const _snowballRot = new THREE.Quaternion();
const _invRot = new THREE.Quaternion();
const _rollPos = new THREE.Vector3();
const _rollBasisRot = new THREE.Quaternion();
const _playerGroup = (COLLISION_GROUPS.PLAYER >>> 16) & 0xffff;
const _invulnerablePlayerGroup = (COLLISION_GROUPS.PLAYER_INVULNERABLE >>> 16) & 0xffff;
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
    snowballId,
    radius,
    isInvulnerable = false,
    parented = false,
}: RemoteSnowballRendererProps) {
    const { world: rapierWorld } = useRapier();
    const rbRef = useRef<RapierRigidBody>(null);
    const groundCache = useRef(new GroundProbeCache());
    const visualRef = useRef<THREE.Group>(null);
    usePlanetLightBounceEntity(visualRef);
    const meshRef = useRef<THREE.Mesh>(null);
    const rollQuat = useRef(new THREE.Quaternion());
    const lastRollPosRef = useRef<THREE.Vector3 | null>(null);
    const localOffsetRef = useRef<THREE.Vector3 | null>(null);
    const previousRadiusRef = useRef(radius);
    const currentSnowballIdRef = useRef(snowballId);
    const colliderRef = useRef<Collider | null>(null);
    const colliderEnabledRef = useRef(true);
    const recoveryBallRef = useRef<{ radius: number; ball: Ball } | null>(null);
    const localPlayerId = useNetworkStore(state => state.playerId);
    const isImmuneToViewer = useHitCooldownRemaining(localPlayerId, ownerPeerId) > 0;
    const localIsInvulnerable = useSnowballStore(
        state => state.invulnerableUntil > Date.now(),
    );
    const [collisionSuppressed, setCollisionSuppressed] = useState(
        isInvulnerable || localIsInvulnerable,
    );
    const noisyGeometry = getSharedNoisySnowballGeometry();

    useEffect(() => () => {
        remoteInterpolatedSnowballPositions.delete(ownerPeerId);
    }, [ownerPeerId]);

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
        if (currentSnowballIdRef.current !== snowballId) {
            currentSnowballIdRef.current = snowballId;
            localOffsetRef.current = null;
        }
        if (!localOffsetRef.current) {
            _invRot.copy(playerRot).conjugate();
            if (useSceneStore.getState().currentScene === 'SNOW' && snowball.position) {
                _offset.set(snowball.position.x, snowball.position.y, snowball.position.z)
                    .sub(playerPos).applyQuaternion(_invRot);
            } else {
                // 눈 행성에서는 플레이어와 동일한 전방 거리로 눈덩이 위치 동기화
                _offset.set(0, 0, snowballSettings.pushOffset + liveRadius);
            }
            localOffsetRef.current = _offset.clone();
            previousRadiusRef.current = liveRadius;
        }
        const localOffset = localOffsetRef.current;
        const oldDistance = Math.hypot(localOffset.x, localOffset.z);
        if (oldDistance > 0.001 && liveRadius !== previousRadiusRef.current) {
            const scale = Math.max(0.1, oldDistance + liveRadius - previousRadiusRef.current) / oldDistance;
            localOffset.x *= scale;
            localOffset.z *= scale;
        }
        previousRadiusRef.current = liveRadius;
        _intendedPos.copy(localOffset).applyQuaternion(playerRot).add(playerPos);
        if (probeSnowballGround(rapierWorld, _intendedPos, _playerUp, liveRadius,
            _surfacePosition, rbRef.current ?? undefined, groundCache.current)) {
            _worldSnowballPos.copy(_surfacePosition);
        } else {
            _worldSnowballPos.copy(_intendedPos);
        }
        if (snowball.isAirborne && snowball.position) {
            const reportedRadius = Math.hypot(snowball.position.x, snowball.position.y, snowball.position.z);
            _worldSnowballPos.setLength(Math.max(_worldSnowballPos.length(), reportedRadius));
        }
        let contactPosition = remoteInterpolatedSnowballPositions.get(ownerPeerId);
        if (!contactPosition) {
            contactPosition = new THREE.Vector3();
            remoteInterpolatedSnowballPositions.set(ownerPeerId, contactPosition);
        }
        contactPosition.copy(_worldSnowballPos);
        _snowballRot.copy(playerRot);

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
                    <SnowballMaterial color="#b0e0ff" isInvulnerable={isInvulnerable} isImmuneToViewer={isImmuneToViewer} crackOwnerId={ownerPeerId} />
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

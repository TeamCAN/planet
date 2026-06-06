import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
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

// 굴림 계산용
const _rDelta = new THREE.Vector3();
const _rAxis = new THREE.Vector3();
const _rLocalDir = new THREE.Vector3();
const _rParentInvQuat = new THREE.Quaternion();
const _rDeltaQ = new THREE.Quaternion();

// 위치 계산용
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

const sameVec3 = (
    a?: { x: number; y: number; z: number },
    b?: { x: number; y: number; z: number },
) => (
    a?.x === b?.x &&
    a?.y === b?.y &&
    a?.z === b?.z
);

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

function RemoteSnowballRenderer({ snowball, parented = false }: RemoteSnowballRendererProps) {
    const { ownerPeerId, radius } = snowball;
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const visualRef = useRef<THREE.Group>(null);
    const meshRef = useRef<THREE.Mesh>(null);
    const rollQuat = useRef(new THREE.Quaternion());
    const lastRollPosRef = useRef<THREE.Vector3 | null>(null);
    const isOverlappingLocalPlayerRef = useRef(false);
    const noisyGeometry = useMemo(() => createNoisySnowballGeometry(), []);

    useFrame(() => {
        const playerPos = remoteInterpolatedPositions.get(ownerPeerId);
        const playerRot = remoteInterpolatedRotations.get(ownerPeerId);
        if (!playerPos || !playerRot) return;

        const zOffset = snowballSettings.pushOffset + radius;

        // 플레이어 앞 수평 오프셋 (월드 공간)
        _offset.set(0, 0, zOffset).applyQuaternion(playerRot);
        // 플레이어의 "위" 방향 (행성 기준 — playerRot에 인코딩)
        _playerUp.set(0, 1, 0).applyQuaternion(playerRot);
        // 눈덩이가 놓여야 할 수평 위치 (높이는 아직 미정)
        _intendedPos.copy(playerPos).add(_offset);

        // 지면 탐색: 충분히 위에서 아래로 레이캐스트
        _downDir.copy(_playerUp).negate();
        const searchHeight = radius + 5;
        _searchOrigin.copy(_intendedPos).addScaledVector(_playerUp, searchHeight);

        const surfaceInfo = PhysicsService.getSurfaceInfo(
            rapierWorld,
            _searchOrigin,
            _downDir,
            searchHeight + 5,
            undefined,
            COLLISION_GROUPS.CAMERA_RAY_FILTER
        );

        // 눈덩이 월드 위치 결정
        if (surfaceInfo && surfaceInfo.timeOfImpact > 0.05) {
            // 지면 hitPoint 위에 radius만큼 올려서 지면에 딱 붙임
            _targetOffset.copy(_playerUp).multiplyScalar(radius);
            _worldSnowballPos.copy(surfaceInfo.hitPoint).add(_targetOffset);
        } else {
            // 레이캐스트 실패 시 fallback: 마지막 위치 유지 또는 단순 오프셋
            if (lastRollPosRef.current) {
                _worldSnowballPos.copy(lastRollPosRef.current);
            } else {
                _targetOffset.copy(_playerUp).multiplyScalar(radius - 1.0);
                _worldSnowballPos.copy(_intendedPos).add(_targetOffset);
            }
        }

        _snowballRot.copy(playerRot);

        if (parented) {
            // 월드 → 플레이어 그룹 로컬 공간 변환
            _invRot.copy(playerRot).conjugate();
            _localSnowballPos.copy(_worldSnowballPos).sub(playerPos).applyQuaternion(_invRot);

            if (visualRef.current) {
                visualRef.current.position.copy(_localSnowballPos);
                visualRef.current.quaternion.identity();
            }
        } else {
            if (visualRef.current) {
                visualRef.current.position.copy(_worldSnowballPos);
                visualRef.current.quaternion.copy(_snowballRot);
            }
        }

        if (meshRef.current) {
            meshRef.current.scale.setScalar(radius);

            // 굴림 애니메이션용 월드 위치
            if (parented && visualRef.current) {
                visualRef.current.getWorldPosition(_rollPos);
                _rollBasisRot.copy(playerRot);
            } else {
                _rollPos.copy(_worldSnowballPos);
                _rollBasisRot.copy(_snowballRot);
            }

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

        // ── 로컬 플레이어 충돌 감지 ──────────────────────────────────────────
        const localPlayerHit: { entity: Entity | null; position: THREE.Vector3 | null } = {
            entity: null,
            position: null,
        };
        kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl], entity) => {
            localPlayerHit.entity = entity;
            localPlayerHit.position = ctrl.targetTranslation
                ? new THREE.Vector3(ctrl.targetTranslation.x, ctrl.targetTranslation.y, ctrl.targetTranslation.z)
                : new THREE.Vector3(ctrl.position.x, ctrl.position.y, ctrl.position.z);
        });

        if (!localPlayerHit.entity || !localPlayerHit.position) return;

        const hitPosition = parented && visualRef.current
            ? visualRef.current.getWorldPosition(_offset)
            : _worldSnowballPos;
        const hitDistance = radius + 0.75;
        const isOverlapping = localPlayerHit.position.distanceTo(hitPosition) <= hitDistance;
        if (!isOverlapping) {
            isOverlappingLocalPlayerRef.current = false;
            return;
        }

        if (isOverlappingLocalPlayerRef.current) return;
        isOverlappingLocalPlayerRef.current = true;

        kootaWorld.spawn(
            SnowballHit({
                ownerEntity: null,
                targetEntity: localPlayerHit.entity,
                hitPosition: { x: hitPosition.x, y: hitPosition.y, z: hitPosition.z },
                impactRadius: radius,
                timestamp: Date.now(),
                ownerProcessed: true,
                targetProcessed: false,
            })
        );
    }, 1);

    return (
        <group ref={visualRef}>
            <mesh ref={meshRef} castShadow receiveShadow geometry={noisyGeometry}>
                <meshStandardMaterial color="#b0e0ff" roughness={0.8} />
            </mesh>
        </group>
    );
}

export default memo(RemoteSnowballRenderer, (prev, next) => (
    prev.snowball.snowballId === next.snowball.snowballId &&
    prev.snowball.ownerPeerId === next.snowball.ownerPeerId &&
    prev.snowball.radius === next.snowball.radius &&
    prev.parented === next.parented &&
    sameVec3(prev.snowball.position, next.snowball.position) &&
    sameQuat(prev.snowball.rotation, next.snowball.rotation)
));

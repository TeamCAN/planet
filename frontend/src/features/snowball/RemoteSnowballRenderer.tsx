import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier, RigidBody, RapierRigidBody, BallCollider } from '@react-three/rapier';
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
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';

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

        // Look up the local player's current entity/position to test for a hit below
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

        // Distance-based overlap test against the local player, gated by a "was already
        // overlapping" flag so a single collision only spawns one SnowballHit event
        const hitDistance = radius + 0.75;
        const isOverlapping = localPlayerHit.position.distanceTo(_worldSnowballPos) <= hitDistance;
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
                targetEntity: localPlayerHit.entity,
                hitPosition: { x: _worldSnowballPos.x, y: _worldSnowballPos.y, z: _worldSnowballPos.z },
                impactRadius: radius,
                timestamp: Date.now(),
                ownerProcessed: true,
                targetProcessed: false,
            }),
        );
    }, 2);

    return (
        <>
            {/* 물리 바디 — 충돌 감지 전용, 시각적 그룹과 별개로 항상 월드 좌표로 위치시킴 */}
            <RigidBody ref={rbRef} type="kinematicPosition" colliders={false}>
                <BallCollider args={[radius]} sensor collisionGroups={COLLISION_GROUPS.REMOTE_SNOWBALL} />
            </RigidBody>

            <group ref={visualRef}>
                <mesh
                    ref={(mesh) => {
                        meshRef.current = mesh;
                        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                    }}
                    castShadow
                    receiveShadow
                    geometry={noisyGeometry}
                >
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
    prev.parented === next.parented &&
    sameVec3(prev.snowball.position, next.snowball.position) &&
    sameQuat(prev.snowball.rotation, next.snowball.rotation)
));

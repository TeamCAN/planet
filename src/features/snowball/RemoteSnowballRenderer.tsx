import { useRef, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BallCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { NetworkRef } from '@/core/traits/NetworkRef';
import { SnowballHit } from '@/core/events/SnowballHit';
import { COLLISION_GROUPS } from '@/global/constants';
import { snowballSettings } from './constants';
import type { SnowballSyncPayload } from '@/features/network/types';
import type { Entity } from 'koota';
import { createNoisySnowballGeometry } from './utils/createNoisySnowballGeometry';
import { remoteInterpolatedPositions, remoteInterpolatedRotations } from '@/features/player/remotePlayerRegistry';

// 굴림 계산용 재사용 객체 (모듈 스코프 — useFrame은 순차 실행이므로 인스턴스 간 충돌 없음)
const _rDelta = new THREE.Vector3();
const _rAxis = new THREE.Vector3();
const _rLocalDir = new THREE.Vector3();
const _rParentInvQuat = new THREE.Quaternion();
const _rDeltaQ = new THREE.Quaternion();

// 눈덩이 위치 계산용 재사용 객체
const _offset = new THREE.Vector3();
const _snowballPos = new THREE.Vector3();

interface RemoteSnowballRendererProps {
    snowball: SnowballSyncPayload;
}

/**
 * 원격 플레이어의 눈덩이를 렌더링하는 컴포넌트
 *
 * - 위치/회전은 네트워크에서 받지 않고 remoteInterpolatedPositions/Rotations 레지스트리에서
 *   읽어 로컬로 계산한다 (이중 보간 제거, 네트워크 대역폭 절감)
 * - radius만 네트워크로 수신
 * - 굴림 쿼터니언은 매 프레임 위치 델타로 로컬 계산 (SnowballRenderer와 동일 로직)
 */
export default function RemoteSnowballRenderer({ snowball }: RemoteSnowballRendererProps) {
    const { ownerPeerId, snowballId, radius } = snowball;

    const kootaWorld = useWorld();
    const rbRef = useRef<RapierRigidBody>(null);
    const visualRef = useRef<THREE.Group>(null);
    const meshRef = useRef<THREE.Mesh>(null);

    const rollQuat = useRef(new THREE.Quaternion());
    const lastRollPosRef = useRef<THREE.Vector3 | null>(null);

    const noisyGeometry = useMemo(() => createNoisySnowballGeometry(), []);

    // 굴림 쿼터니언 계산 — 현재 프레임 위치 델타에서 로컬 계산 (SnowballRenderer와 동일 로직)
    useFrame(() => {
        if (!meshRef.current) return;

        const playerPos = remoteInterpolatedPositions.get(ownerPeerId);
        const playerRot = remoteInterpolatedRotations.get(ownerPeerId);
        if (!playerPos || !playerRot) return;

        // 눈덩이 월드 위치 계산: 플레이어 앞에 오프셋
        const zOffset = snowballSettings.pushOffset + radius;
        _offset.set(0, 0, zOffset).applyQuaternion(playerRot);
        _snowballPos.copy(playerPos).add(_offset);

        if (!lastRollPosRef.current) {
            lastRollPosRef.current = _snowballPos.clone();
            return;
        }

        _rDelta.subVectors(_snowballPos, lastRollPosRef.current);
        const dist = _rDelta.length();
        lastRollPosRef.current.copy(_snowballPos);

        if (dist < 0.001) return;

        _rDelta.divideScalar(dist);
        _rParentInvQuat.copy(playerRot).conjugate();
        _rLocalDir.copy(_rDelta).applyQuaternion(_rParentInvQuat);

        _rAxis.set(_rLocalDir.z, 0, -_rLocalDir.x);
        const axisLen = _rAxis.length();
        if (axisLen < 0.001) return;

        _rAxis.divideScalar(axisLen);
        _rDeltaQ.setFromAxisAngle(_rAxis, dist / radius);
        rollQuat.current.premultiply(_rDeltaQ).normalize();
        meshRef.current.quaternion.copy(rollQuat.current);
    });

    // priority 1 — 물리 바디·비주얼 위치를 레지스트리 기반으로 동기화
    useFrame(() => {
        const playerPos = remoteInterpolatedPositions.get(ownerPeerId);
        const playerRot = remoteInterpolatedRotations.get(ownerPeerId);
        if (!playerPos || !playerRot) return;

        const zOffset = snowballSettings.pushOffset + radius;
        _offset.set(0, 0, zOffset).applyQuaternion(playerRot);
        _snowballPos.copy(playerPos).add(_offset);

        rbRef.current?.setTranslation(
            { x: _snowballPos.x, y: _snowballPos.y, z: _snowballPos.z },
            true
        );
        rbRef.current?.setRotation(
            { x: playerRot.x, y: playerRot.y, z: playerRot.z, w: playerRot.w },
            true
        );

        if (visualRef.current) {
            visualRef.current.position.copy(_snowballPos);
            visualRef.current.quaternion.copy(playerRot);
        }
        if (meshRef.current) {
            meshRef.current.scale.setScalar(radius);
        }
    }, 1);

    const handleCollisionEnter = ({ other: _other }: { other: { rigidBodyObject?: { userData?: unknown } | null } }) => {
        if (!rbRef.current) return;

        const pos = rbRef.current.translation();

        let localPlayerEntity: Entity | null = null;
        kootaWorld.query(IsPlayer).updateEach((_, entity) => {
            localPlayerEntity = entity;
        });

        let ownerEntity: Entity | null = null;
        kootaWorld.query(NetworkRef).updateEach(([netRef], entity) => {
            if (netRef.peerId === ownerPeerId) ownerEntity = entity;
        });

        if (localPlayerEntity) {
            kootaWorld.spawn(
                SnowballHit({
                    ownerEntity,
                    targetEntity: localPlayerEntity,
                    hitPosition: { x: pos.x, y: pos.y, z: pos.z },
                    impactRadius: radius,
                    timestamp: Date.now(),
                    ownerProcessed: true,
                    targetProcessed: false,
                })
            );
        }
    };

    return (
        <>
            {/* 물리 바디 — 충돌 감지 전용 */}
            <RigidBody
                ref={rbRef}
                type="kinematicPosition"
                colliders={false}
                onCollisionEnter={handleCollisionEnter}
                userData={{ snowballId, ownerPeerId }}
            >
                <BallCollider args={[radius]} collisionGroups={COLLISION_GROUPS.REMOTE_SNOWBALL} />
            </RigidBody>

            {/* 비주얼 — 굴림·위치를 priority 1 useFrame에서 직접 세팅 */}
            <group ref={visualRef}>
                <mesh ref={meshRef} castShadow receiveShadow geometry={noisyGeometry}>
                    <meshStandardMaterial color="#b0e0ff" roughness={0.8} />
                </mesh>
            </group>
        </>
    );
}

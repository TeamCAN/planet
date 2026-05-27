import { useRef, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BallCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { NetworkRef } from '@/core/traits/NetworkRef';
import { SnowballHit } from '@/core/events/SnowballHit';
import { COLLISION_GROUPS } from '@/global/constants';
import type { SnowballSyncPayload } from '@/features/network/types';
import type { Entity } from 'koota';
import { createNoisySnowballGeometry } from './utils/createNoisySnowballGeometry';

const INTERPOLATION_SPEED = 0.2;

// 굴림 계산용 재사용 객체 (모듈 스코프 — useFrame은 순차 실행이므로 인스턴스 간 충돌 없음)
const _rDelta = new THREE.Vector3();
const _rAxis = new THREE.Vector3();
const _rLocalDir = new THREE.Vector3();
const _rParentInvQuat = new THREE.Quaternion();
const _rDeltaQ = new THREE.Quaternion();

interface RemoteSnowballRendererProps {
    snowball: SnowballSyncPayload;
}

/**
 * 원격 플레이어의 눈덩이를 렌더링하는 컴포넌트
 *
 * - 물리 바디(충돌)와 비주얼(메쉬)을 분리 — SnowballRenderer와 동일한 구조
 * - 로컬과 같은 노이즈 지오메트리 사용
 * - 이동 방향·거리에서 굴림 쿼터니언을 로컬에서 계산 (네트워크 전송 불필요)
 */
export default function RemoteSnowballRenderer({ snowball }: RemoteSnowballRendererProps) {
    const { ownerPeerId, snowballId, position, rotation, radius } = snowball;

    const kootaWorld = useWorld();
    const rbRef = useRef<RapierRigidBody>(null);
    const visualRef = useRef<THREE.Group>(null);
    const meshRef = useRef<THREE.Mesh>(null);

    const targetPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const currentPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const targetRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const currentRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const isInitializedRef = useRef(false);

    const rollQuat = useRef(new THREE.Quaternion());
    const lastRollPosRef = useRef<THREE.Vector3 | null>(null);

    const noisyGeometry = useMemo(() => createNoisySnowballGeometry(), []);

    // 네트워크에서 새 위치/회전 수신 시 목표값 업데이트
    useEffect(() => {
        targetPositionRef.current.set(position.x, position.y, position.z);
        targetRotationRef.current.set(rotation.x, rotation.y, rotation.z, rotation.w);

        if (!isInitializedRef.current && rbRef.current) {
            currentPositionRef.current.copy(targetPositionRef.current);
            currentRotationRef.current.copy(targetRotationRef.current);
            rbRef.current.setTranslation(position, true);
            rbRef.current.setRotation(rotation, true);
            isInitializedRef.current = true;
        }
    }, [position.x, position.y, position.z, rotation.x, rotation.y, rotation.z, rotation.w]);

    // 굴림 쿼터니언 계산 — 보간된 위치 델타에서 로컬로 계산 (SnowballRenderer와 동일 로직)
    useFrame(() => {
        if (!meshRef.current) return;

        const currentPos = currentPositionRef.current;
        if (!lastRollPosRef.current) {
            lastRollPosRef.current = currentPos.clone();
            return;
        }

        _rDelta.subVectors(currentPos, lastRollPosRef.current);
        const dist = _rDelta.length();
        lastRollPosRef.current.copy(currentPos);

        if (dist < 0.001) return;

        _rDelta.divideScalar(dist);
        _rParentInvQuat.copy(currentRotationRef.current).conjugate();
        _rLocalDir.copy(_rDelta).applyQuaternion(_rParentInvQuat);

        _rAxis.set(_rLocalDir.z, 0, -_rLocalDir.x);
        const axisLen = _rAxis.length();
        if (axisLen < 0.001) return;

        _rAxis.divideScalar(axisLen);
        _rDeltaQ.setFromAxisAngle(_rAxis, dist / radius);
        rollQuat.current.premultiply(_rDeltaQ).normalize();
        meshRef.current.quaternion.copy(rollQuat.current);
    });

    // priority 1 — 보간 적용 후 물리 바디·비주얼 위치 동기화
    useFrame(() => {
        if (!rbRef.current) return;

        if (!isInitializedRef.current) {
            currentPositionRef.current.copy(targetPositionRef.current);
            currentRotationRef.current.copy(targetRotationRef.current);
            rbRef.current.setTranslation(
                { x: currentPositionRef.current.x, y: currentPositionRef.current.y, z: currentPositionRef.current.z },
                true
            );
            rbRef.current.setRotation(
                { x: currentRotationRef.current.x, y: currentRotationRef.current.y, z: currentRotationRef.current.z, w: currentRotationRef.current.w },
                true
            );
            isInitializedRef.current = true;
            return;
        }

        currentPositionRef.current.lerp(targetPositionRef.current, INTERPOLATION_SPEED);
        currentRotationRef.current.slerp(targetRotationRef.current, INTERPOLATION_SPEED);

        rbRef.current.setTranslation(
            { x: currentPositionRef.current.x, y: currentPositionRef.current.y, z: currentPositionRef.current.z },
            true
        );
        rbRef.current.setRotation(
            { x: currentRotationRef.current.x, y: currentRotationRef.current.y, z: currentRotationRef.current.z, w: currentRotationRef.current.w },
            true
        );

        if (visualRef.current) {
            visualRef.current.position.copy(currentPositionRef.current);
            visualRef.current.quaternion.copy(currentRotationRef.current);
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

            {/* 비주얼 — 굴림·보간 위치를 priority 1 useFrame에서 직접 세팅 */}
            <group ref={visualRef}>
                <mesh ref={meshRef} castShadow receiveShadow geometry={noisyGeometry}>
                    <meshStandardMaterial color="#b0e0ff" roughness={0.8} />
                </mesh>
            </group>
        </>
    );
}

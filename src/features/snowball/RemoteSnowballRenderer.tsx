import { useRef, useEffect } from 'react';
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

const INTERPOLATION_SPEED = 0.2;

interface RemoteSnowballRendererProps {
    snowball: SnowballSyncPayload;
}

/**
 * 원격 플레이어의 눈덩이를 렌더링하는 컴포넌트
 *
 * - useRemoteSnowballStore에서 위치/회전/반지름 수신 → 보간하여 렌더링
 * - REMOTE_SNOWBALL 충돌 그룹: 로컬 플레이어와만 충돌
 * - 로컬 플레이어와 충돌 시 SnowballHit 이벤트를 ECS 월드에 스폰
 */
export default function RemoteSnowballRenderer({ snowball }: RemoteSnowballRendererProps) {
    const { ownerPeerId, snowballId, position, rotation, radius } = snowball;

    const kootaWorld = useWorld();
    const rbRef = useRef<RapierRigidBody>(null);

    const targetPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const currentPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const targetRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const currentRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const isInitializedRef = useRef(false);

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

    // 매 프레임 위치/회전 보간 적용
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
    });

    const handleCollisionEnter = ({ other }: { other: { rigidBodyObject?: { userData?: unknown } | null } }) => {
        if (!rbRef.current) return;

        const pos = rbRef.current.translation();

        let localPlayerEntity: Entity | null = null;
        kootaWorld.query(IsPlayer).updateEach((_, entity) => {
            localPlayerEntity = entity;
        });

        let ownerEntity: Entity | null = null;
        kootaWorld.query(NetworkRef).updateEach(([netRef], entity) => {
            if (netRef.peerId === ownerPeerId) {
                ownerEntity = entity;
            }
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
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
            onCollisionEnter={handleCollisionEnter}
            userData={{ snowballId, ownerPeerId }}
        >
            <BallCollider args={[radius]} collisionGroups={COLLISION_GROUPS.REMOTE_SNOWBALL} />

            <mesh castShadow receiveShadow>
                <sphereGeometry args={[radius, 32, 32]} />
                <meshStandardMaterial color="#b0e0ff" roughness={0.8} />
            </mesh>
        </RigidBody>
    );
}

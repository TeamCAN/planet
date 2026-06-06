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
import { useDissolveEntry } from '@/features/graphic/hooks/useDissolveEntry';

// 위치 보간 속도 (RemotePlayerRenderer와 동일한 값 사용)
const INTERPOLATION_SPEED = 0.2;

interface RemoteSnowballRendererProps {
    snowball: SnowballSyncPayload;
}

/**
 * 원격 플레이어의 눈덩이를 렌더링하는 컴포넌트
 *
 * - useRemoteSnowballStore에서 위치/반지름 수신 → 보간하여 렌더링
 * - REMOTE_SNOWBALL 충돌 그룹: 로컬 플레이어와만 충돌
 * - 로컬 플레이어와 충돌 시 SnowballHit 이벤트를 ECS 월드에 스폰
 */
export default function RemoteSnowballRenderer({ snowball }: RemoteSnowballRendererProps) {
    const { ownerPeerId, snowballId, position, radius } = snowball;

    const kootaWorld = useWorld();
    const rbRef = useRef<RapierRigidBody>(null);

    const targetPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const currentPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const isInitializedRef = useRef(false);

    // 눈덩이 등장 시 dissolve 효과
    const meshRef = useRef<THREE.Group>(null!);
    useDissolveEntry(meshRef, {
        duration: 3,
        freq: 10.0,
        edgeColor: '#7cf3ff',
        edgeIntensity: 2.5,
    });

    // 네트워크에서 새 위치 수신 시 목표 위치 업데이트
    useEffect(() => {
        targetPositionRef.current.set(position.x, position.y, position.z);

        if (!isInitializedRef.current && rbRef.current) {
            currentPositionRef.current.copy(targetPositionRef.current);
            rbRef.current.setTranslation(position, true);
            isInitializedRef.current = true;
        }
    }, [position.x, position.y, position.z]);

    // 매 프레임 보간 적용
    useFrame(() => {
        if (!rbRef.current) return;

        if (!isInitializedRef.current) {
            currentPositionRef.current.copy(targetPositionRef.current);
            rbRef.current.setTranslation(
                { x: currentPositionRef.current.x, y: currentPositionRef.current.y, z: currentPositionRef.current.z },
                true
            );
            isInitializedRef.current = true;
            return;
        }

        currentPositionRef.current.lerp(targetPositionRef.current, INTERPOLATION_SPEED);
        rbRef.current.setTranslation(
            { x: currentPositionRef.current.x, y: currentPositionRef.current.y, z: currentPositionRef.current.z },
            true
        );
    });

    const handleCollisionEnter = ({ other }: { other: { rigidBodyObject?: { userData?: unknown } | null } }) => {
        if (!rbRef.current) return;

        // REMOTE_SNOWBALL은 PLAYER 그룹과만 충돌하므로 로컬 플레이어가 맞은 것
        const pos = rbRef.current.translation();

        let localPlayerEntity: Entity | null = null;
        kootaWorld.query(IsPlayer).updateEach((_, entity) => {
            localPlayerEntity = entity;
        });

        // 눈덩이 소유자(원격 플레이어) 엔티티 조회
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
                    // 원격 눈덩이: 공격자 처리는 상대방 측에서 수행 → ownerProcessed=true로 초기화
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

          <mesh ref={meshRef} castShadow receiveShadow>
              <sphereGeometry args={[radius, 32, 32]} />
              {/* 원격 눈덩이는 연한 하늘색으로 표시해 로컬 눈덩이와 구분 */}
              <meshStandardMaterial color="#b0e0ff" roughness={0.8} />
          </mesh>
      </RigidBody>
    );
}

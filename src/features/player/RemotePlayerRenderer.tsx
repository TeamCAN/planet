import { useRef, useEffect } from 'react';
import { RigidBody, RapierRigidBody } from '@react-three/rapier';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { useWorld } from 'koota/react';
import { NetworkRef, NetworkObject } from '@/core/traits/NetworkRef';
import { COLLISION_GROUPS } from '@/global/constants';
import { remoteInterpolatedPositions, remoteInterpolatedRotations } from './remotePlayerRegistry';

interface RemotePlayerProps {
    peerId: string;
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
}

// 보간(interpolation) 속도 조절 상수
// 값이 클수록 빠르게 목표 위치에 도달 (0~1 사이 권장)
const INTERPOLATION_SPEED = 0.2;

export default function RemotePlayerRenderer({ peerId, position, rotation }: RemotePlayerProps) {
    const rbRef = useRef<RapierRigidBody>(null);
    const kootaWorld = useWorld();
    const nameMeta = useNameTagStore(state => state.nameTags[peerId]);
    const displayName = nameMeta?.displayName ?? peerId.slice(0, 8);

    // === 보간을 위한 내부 상태 ===
    // 네트워크에서 받은 목표 위치와 현재 렌더링 위치를 분리하여 관리
    const targetPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const currentPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const targetRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const currentRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));

    // 초기화 플래그: 첫 위치는 보간 없이 즉시 적용
    const isInitializedRef = useRef(false);

    // === Koota 엔티티 등록: NetworkRef trait으로 ECS 시스템에서 원격 플레이어를 조회할 수 있도록 함 ===
    useEffect(() => {
        let remoteEntity: ReturnType<typeof kootaWorld.spawn> | null = null;

        // Rapier RigidBody 초기화가 완료된 후 스폰 (PlayerRenderer와 동일한 패턴)
        const timeoutId = setTimeout(() => {
            if (!rbRef.current) return;
            remoteEntity = kootaWorld.spawn(NetworkRef(new NetworkObject(peerId, rbRef.current)));
        }, 10);

        return () => {
            clearTimeout(timeoutId);
            remoteEntity?.destroy();
            remoteInterpolatedPositions.delete(peerId);
            remoteInterpolatedRotations.delete(peerId);
        };
    }, [peerId, kootaWorld]);

    // === 네트워크에서 새 Transform 받았을 때 목표 위치 업데이트 ===
    useEffect(() => {
        // 목표 위치 업데이트
        targetPositionRef.current.set(position.x, position.y, position.z);
        targetRotationRef.current.set(rotation.x, rotation.y, rotation.z, rotation.w);

        // 첫 위치는 바로 적용 (보간 없이)
        if (!isInitializedRef.current && rbRef.current) {
            currentPositionRef.current.copy(targetPositionRef.current);
            currentRotationRef.current.copy(targetRotationRef.current);
            rbRef.current.setTranslation(position, true);
            rbRef.current.setRotation(rotation, true);
            isInitializedRef.current = true;
        }
    }, [position.x, position.y, position.z, rotation.x, rotation.y, rotation.z, rotation.w]);

    // === 매 프레임마다 부드럽게 보간하여 이동 ===
    useFrame(() => {
        if (!rbRef.current) return;

        // 초기화되지 않았으면 즉시 초기화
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

        // 선형 보간(Lerp)을 사용하여 현재 위치를 목표 위치로 부드럽게 이동
        // lerp(start, end, alpha) = start + (end - start) * alpha
        currentPositionRef.current.lerp(targetPositionRef.current, INTERPOLATION_SPEED);

        // 구면 선형 보간(Slerp)을 사용하여 회전을 부드럽게 적용
        // Quaternion은 lerp보다 slerp가 더 자연스러움
        currentRotationRef.current.slerp(targetRotationRef.current, INTERPOLATION_SPEED);

        // RigidBody에 보간된 위치와 회전 적용
        rbRef.current.setTranslation(
            { x: currentPositionRef.current.x, y: currentPositionRef.current.y, z: currentPositionRef.current.z },
            true // wake: true로 설정하여 물리 시뮬레이션 활성화
        );
        rbRef.current.setRotation(
            { x: currentRotationRef.current.x, y: currentRotationRef.current.y, z: currentRotationRef.current.z, w: currentRotationRef.current.w },
            true
        );

        // 보간된 transform을 레지스트리에 기록 — RemoteSnowballRenderer가 읽어 눈덩이 위치 계산에 사용
        let regPos = remoteInterpolatedPositions.get(peerId);
        if (!regPos) {
            regPos = new THREE.Vector3();
            remoteInterpolatedPositions.set(peerId, regPos);
        }
        regPos.copy(currentPositionRef.current);

        let regRot = remoteInterpolatedRotations.get(peerId);
        if (!regRot) {
            regRot = new THREE.Quaternion();
            remoteInterpolatedRotations.set(peerId, regRot);
        }
        regRot.copy(currentRotationRef.current);
    });

    return (
        <group>
            {/* Kinematic RigidBody: 물리 엔진에 의해 움직이지 않고 코드로 직접 제어 */}
            <RigidBody
                ref={rbRef}
                type="kinematicPosition"
                colliders="cuboid"
                enabledRotations={[false, false, false]}
                collisionGroups={COLLISION_GROUPS.REMOTE_PLAYER}
                // userData: SnowballRenderer 충돌 핸들러에서 원격 플레이어를 식별할 때 사용
                userData={{ peerId }}
            >
                <group position={[0, 2.2, 0]}>
                  <NameTagLabel displayName={displayName} />
                </group>
                
                {/* 원격 플레이어 모델: 청록색 캡슐로 표시 */}
                <mesh castShadow>
                    <capsuleGeometry args={[0.5, 1, 16, 32]} />
                    <meshStandardMaterial color="cyan" />
                </mesh>
            </RigidBody>


            {/* 그림자 캐스터: 행성 표면에 그림자 투영 */}
            <ShadowCaster targetRef={rbRef} />
        </group>
    );
}

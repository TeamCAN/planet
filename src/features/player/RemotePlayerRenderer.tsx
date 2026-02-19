import { useRef, useEffect } from 'react';
import { RigidBody, RapierRigidBody } from '@react-three/rapier';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import type { NameTagLabelHandle } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';

interface RemotePlayerProps {
    peerId: string;
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
}

/**
 * 보간 속도 (60fps 기준)
 * 델타 타임 공식으로 변환되므로 어떤 주사율에서도 동일한 체감 속도
 */
const INTERPOLATION_SPEED = 0.2;

export default function RemotePlayerRenderer({ peerId, position, rotation }: RemotePlayerProps) {
    const rbRef = useRef<RapierRigidBody>(null);
    const nameTagRef = useRef<NameTagLabelHandle>(null);
    const nameMeta = useNameTagStore(state => state.nameTags[peerId]);
    const displayName = nameMeta?.displayName ?? peerId.slice(0, 8);

    // === 보간을 위한 내부 상태 ===
    const targetPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const currentPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const targetRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const currentRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));

    const isInitializedRef = useRef(false);

    // === 네트워크에서 새 Transform 받았을 때 목표 위치 업데이트 ===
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

    // === 매 프레임 보간 + 이름표 동시 갱신 ===
    // delta를 사용하여 60fps / 180fps 등 어떤 주사율에서도 동일한 보간 속도 유지
    // 공식: alpha = 1 - (1 - speed)^(delta * 60)
    // - 60fps (delta≈0.0167): alpha ≈ 0.200 (INTERPOLATION_SPEED 그대로)
    // - 180fps (delta≈0.0056): alpha ≈ 0.073 (3배 더 자주 실행되어 최종 결과 동일)
    useFrame((_, delta) => {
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

        // 델타 타임 기반 보간 계수 — 주사율 무관하게 동일한 속도
        const alpha = 1 - Math.pow(1 - INTERPOLATION_SPEED, delta * 60);

        currentPositionRef.current.lerp(targetPositionRef.current, alpha);
        currentRotationRef.current.slerp(targetRotationRef.current, alpha);

        rbRef.current.setTranslation(
            { x: currentPositionRef.current.x, y: currentPositionRef.current.y, z: currentPositionRef.current.z },
            true
        );
        rbRef.current.setRotation(
            { x: currentRotationRef.current.x, y: currentRotationRef.current.y, z: currentRotationRef.current.z, w: currentRotationRef.current.w },
            true
        );

        // 바디 위치 갱신 직후 같은 프레임에서 이름표도 동시에 갱신 → 잔상 없음
        nameTagRef.current?.setPosition(
            currentPositionRef.current.x,
            currentPositionRef.current.y,
            currentPositionRef.current.z,
        );
    });

    return (
        <group>
            <RigidBody
                ref={rbRef}
                type="kinematicPosition"
                colliders="cuboid"
                enabledRotations={[false, false, false]}
            >
                <mesh castShadow>
                    <capsuleGeometry args={[0.5, 1, 16, 32]} />
                    <meshStandardMaterial color="cyan" />
                </mesh>
            </RigidBody>

            <NameTagLabel ref={nameTagRef} displayName={displayName} />

            <ShadowCaster targetRef={rbRef} />
        </group>
    );
}

import { useRef, useEffect } from 'react';
import { RigidBody, RapierRigidBody, CapsuleCollider } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { COLLISION_GROUPS } from '@/global/constants';
import { useDissolveEntry } from '../graphic/hooks/useDissolveEntry';
import { useRemoteSnowballStore } from '../snowball/stores/useRemoteSnowballStore';
import RemoteSnowballRenderer from '../snowball/RemoteSnowballRenderer';
import { remoteInterpolatedPositions, remoteInterpolatedRotations } from './remotePlayerRegistry';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';

// Props for rendering a single remote player, using the latest network transform received.
interface RemotePlayerProps {
    peerId: string;
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
}

// 보간(interpolation) 속도 조절 상수
// 값이 클수록 빠르게 목표 위치에 도달 (0~1 사이 권장)
const INTERPOLATION_SPEED = 0.2;

// Renders a remote player's kinematic rigid body, smoothly interpolating toward the latest
// network transform each frame and exposing the interpolated pose via the shared registry.
export default function RemotePlayerRenderer({ peerId, position, rotation }: RemotePlayerProps) {
    // groupRef 대신 rbRef를 중심으로 제어합니다.
    const rbRef = useRef<RapierRigidBody>(null);
    const nameMeta = useNameTagStore(state => state.nameTags[peerId]);
    const snowball = useRemoteSnowballStore(state => state.snowballs[peerId]);
    const displayName = nameMeta?.displayName ?? peerId.slice(0, 8);

    const targetPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const currentPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const targetRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const currentRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const isInitializedRef = useRef(false);

    const meshRef = useRef<THREE.Group>(null);
    usePlanetLightBounceEntity(meshRef);
     // 플레이어 입장 시 dissolve 효과로 등장
    useDissolveEntry(meshRef, {
      duration: 3.0,
      freq: 4.0,
      edgeColor: '#7cf3ff',
      edgeIntensity: 2.0,
    });

    // Update interpolation targets whenever a new network transform arrives; on the very first
    // update, snap the rigid body immediately instead of interpolating from the default origin.
    useEffect(() => {
        targetPositionRef.current.set(position.x, position.y, position.z);
        targetRotationRef.current.set(rotation.x, rotation.y, rotation.z, rotation.w);

        if (!isInitializedRef.current) {
            currentPositionRef.current.copy(targetPositionRef.current);
            currentRotationRef.current.copy(targetRotationRef.current);
            
            // 초기화 시점에 물리 바디 위치도 즉시 맞춰줍니다.
            if (rbRef.current) {
                rbRef.current.setTranslation(currentPositionRef.current, true);
                rbRef.current.setRotation(currentRotationRef.current, true);
            }
            isInitializedRef.current = true;
        }
    }, [position.x, position.y, position.z, rotation.x, rotation.y, rotation.z, rotation.w]);

    // Clean up this peer's entries from the shared registry when the renderer unmounts.
    useEffect(() => {
        return () => {
            remoteInterpolatedPositions.delete(peerId);
            remoteInterpolatedRotations.delete(peerId);
        };
    }, [peerId]);

    // Each frame, ease the current position/rotation toward the target and push the
    // result into both the kinematic rigid body and the shared interpolation registry.
    useFrame(() => {
        currentPositionRef.current.lerp(targetPositionRef.current, INTERPOLATION_SPEED);
        currentRotationRef.current.slerp(targetRotationRef.current, INTERPOLATION_SPEED);

        if (rbRef.current) {
            rbRef.current.setNextKinematicTranslation(currentPositionRef.current);
            rbRef.current.setNextKinematicRotation(currentRotationRef.current);
        }

        // 레지스트리 업데이트 (다른 ECS 시스템 등에서 참조용)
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
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
            enabledRotations={[true, true, true]}
            collisionGroups={COLLISION_GROUPS.REMOTE_PLAYER}
            userData={{ peerId }}
        >
            <CapsuleCollider args={[0.5, 0.5]} collisionGroups={COLLISION_GROUPS.REMOTE_PLAYER} />

            <group position={[0, 2.2, 0]}>
                <NameTagLabel displayName={displayName} />
            </group>

            <mesh ref={meshRef} castShadow>
                <capsuleGeometry args={[0.5, 1, 16, 32]} />
                <StandardNodeMaterial color="cyan" />
            </mesh>
            {snowball && <RemoteSnowballRenderer snowball={snowball} parented />}
        </RigidBody>
    );
}

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { remoteInterpolatedPositions, remoteInterpolatedRotations } from './remotePlayerRegistry';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import RemoteSnowballRenderer from '@/features/snowball/RemoteSnowballRenderer';
import { useDissolveEntry } from '@/features/graphic/hooks/useDissolveEntry';

interface RemotePlayerProps {
    peerId?: string;
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
}

const INTERPOLATION_SPEED = 0.2;

export default function RemotePlayerRenderer({ peerId = 'remote-player', position, rotation }: RemotePlayerProps) {
    const groupRef = useRef<THREE.Group>(null);
    const nameMeta = useNameTagStore(state => state.nameTags[peerId]);
    const snowball = useRemoteSnowballStore(state => state.snowballs[peerId]);
    const displayName = nameMeta?.displayName ?? peerId.slice(0, 8);

    const targetPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const currentPositionRef = useRef(new THREE.Vector3(position.x, position.y, position.z));
    const targetRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const currentRotationRef = useRef(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
    const isInitializedRef = useRef(false);

    const meshRef = useRef<THREE.Group>(null!);

    // 플레이어 입장 시 dissolve 효과로 등장
    useDissolveEntry(meshRef, {
        duration: 3,
        freq: 4.0,
        edgeColor: '#7cf3ff',
        edgeIntensity: 2.0,
      });
    

    // === Koota 엔티티 등록: NetworkRef trait으로 ECS 시스템에서 원격 플레이어를 조회할 수 있도록 함 ===
    useEffect(() => {
        targetPositionRef.current.set(position.x, position.y, position.z);
        targetRotationRef.current.set(rotation.x, rotation.y, rotation.z, rotation.w);

        if (!isInitializedRef.current) {
            currentPositionRef.current.copy(targetPositionRef.current);
            currentRotationRef.current.copy(targetRotationRef.current);
            isInitializedRef.current = true;
        }
    }, [position.x, position.y, position.z, rotation.x, rotation.y, rotation.z, rotation.w]);

    useEffect(() => {
        return () => {
            remoteInterpolatedPositions.delete(peerId);
            remoteInterpolatedRotations.delete(peerId);
        };
    }, [peerId]);

    useFrame(() => {
        currentPositionRef.current.lerp(targetPositionRef.current, INTERPOLATION_SPEED);
        currentRotationRef.current.slerp(targetRotationRef.current, INTERPOLATION_SPEED);

        if (groupRef.current) {
            groupRef.current.position.copy(currentPositionRef.current);
            groupRef.current.quaternion.copy(currentRotationRef.current);
        }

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
        <group ref={groupRef} position={[position.x, position.y, position.z]} quaternion={currentRotationRef.current}>
            <group position={[0, 2.2, 0]}>
                <NameTagLabel displayName={displayName} />
            </group>
            <mesh castShadow>
                <capsuleGeometry args={[0.5, 1, 16, 32]} />
                <meshStandardMaterial color="cyan" />
            </mesh>
            {snowball && <RemoteSnowballRenderer snowball={snowball} parented />}
        </group>
    );
}

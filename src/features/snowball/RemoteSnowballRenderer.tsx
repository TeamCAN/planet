import { useRef, useEffect } from 'react';
import { RigidBody, RapierRigidBody, BallCollider } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useSnowballStore } from './stores/useSnowballStore';

interface RemoteSnowballProps {
    peerId: string;
}

const INTERPOLATION_SPEED = 0.2;

export default function RemoteSnowballRenderer({ peerId }: RemoteSnowballProps) {
    const rbRef = useRef<RapierRigidBody>(null!);
    const snowballData = useSnowballStore(state => state.snowballs[peerId]);

    const targetPos = useRef(new THREE.Vector3());
    const currentPos = useRef(new THREE.Vector3());
    const targetRot = useRef(new THREE.Quaternion());
    const currentRot = useRef(new THREE.Quaternion());
    const targetRadius = useRef(0.5);
    const currentRadius = useRef(0.5);

    const isInitialized = useRef(false);

    useEffect(() => {
        if (!snowballData) return;

        targetPos.current.set(snowballData.position.x, snowballData.position.y, snowballData.position.z);
        targetRot.current.set(snowballData.rotation.x, snowballData.rotation.y, snowballData.rotation.z, snowballData.rotation.w);
        targetRadius.current = snowballData.radius;

        if (!isInitialized.current && rbRef.current) {
            currentPos.current.copy(targetPos.current);
            currentRot.current.copy(targetRot.current);
            currentRadius.current = targetRadius.current;
            rbRef.current.setTranslation(targetPos.current, true);
            rbRef.current.setRotation(targetRot.current, true);
            isInitialized.current = true;
        }
    }, [snowballData]);

    useFrame(() => {
        if (!rbRef.current || !snowballData) return;

        if (!isInitialized.current) {
            currentPos.current.copy(targetPos.current);
            currentRot.current.copy(targetRot.current);
            currentRadius.current = targetRadius.current;
            rbRef.current.setTranslation(currentPos.current, true);
            rbRef.current.setRotation(currentRot.current, true);
            isInitialized.current = true;
            return;
        }

        currentPos.current.lerp(targetPos.current, INTERPOLATION_SPEED);
        currentRot.current.slerp(targetRot.current, INTERPOLATION_SPEED);
        currentRadius.current += (targetRadius.current - currentRadius.current) * INTERPOLATION_SPEED;

        rbRef.current.setTranslation(currentPos.current, true);
        rbRef.current.setRotation(currentRot.current, true);
    });

    if (!snowballData) return null;

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
        >
            <BallCollider args={[currentRadius.current]} />
            <mesh castShadow receiveShadow>
                <sphereGeometry args={[currentRadius.current, 32, 32]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>
        </RigidBody>
    );
}

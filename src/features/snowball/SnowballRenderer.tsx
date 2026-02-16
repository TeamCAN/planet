import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh, Vector3 } from "three";
import { BallCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import { snowballSettings } from "./constants";
import * as THREE from "three";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";

export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const meshRef = useRef<Mesh>(null);
    const rbRef = useRef<RapierRigidBody>(null!);
    const [radius, setRadius] = useState(snowballSettings.initialRadius);
    const lastPosition = useRef<Vector3 | null>(null);

    // Accumulated distance to calculate growth
    const distanceTraveled = useRef(0);

    useFrame(() => {
        if (!meshRef.current || !rbRef.current) return;

        // Koota 월드에서 플레이어 캐릭터 정보를 가져옵니다
        let playerPos: THREE.Vector3 | null = null;
        let playerUp: THREE.Vector3 | null = null;
        let playerRotation: THREE.Quaternion | null = null;

        kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
            playerPos = new THREE.Vector3().copy(ctrl.position);
            playerUp = new THREE.Vector3().copy(ctrl.up);
            // 플레이어의 현재 회전값 (리지드바디에서 가져옴)
            playerRotation = ctrl.rigidBody.rotation() as unknown as THREE.Quaternion;
        });

        if (!playerPos || !playerUp || !playerRotation) return;

        // 플레이어 정면 방향으로 오프셋 계산
        const zOffset = snowballSettings.pushOffset + radius;
        const yOffset = radius - 1.0;

        // 눈덩이가 플레이어 정면에 위치하도록 월드 좌표 계산
        const targetPos = new THREE.Vector3(0, yOffset, zOffset)
            .applyQuaternion(playerRotation)
            .add(playerPos);

        // 물리 객체 이동
        rbRef.current.setNextKinematicTranslation(targetPos);
        // 물리 객체의 회전은 플레이어의 공전 방향(Up벡터 기반)을 따르게 함
        rbRef.current.setNextKinematicRotation(playerRotation);

        if (lastPosition.current) {
            const distance = targetPos.distanceTo(lastPosition.current);

            if (distance > 0) {
                distanceTraveled.current += distance;

                const newRadius = Math.min(
                    snowballSettings.initialRadius + distanceTraveled.current * snowballSettings.growthFactor,
                    snowballSettings.maxRadius
                );

                if (newRadius !== radius) {
                    setRadius(newRadius);
                    useSnowballStore.getState().setRadius(newRadius);
                }

                // 굴러가는 시각적 효과 (로컬 X축 회전)
                const rotationAngle = distance / radius;
                meshRef.current.rotateX(rotationAngle);
            }
        }

        lastPosition.current = targetPos.clone();
    });

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
        >
            <BallCollider args={[radius]} />

            {/* 시각적 메지는 물리 객체 중심에 위치 (이미 Translation으로 위치를 잡았으므로 오프셋 불필요) */}
            <mesh ref={meshRef} castShadow receiveShadow>
                <sphereGeometry args={[radius, 32, 32]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>
        </RigidBody>
    );
}

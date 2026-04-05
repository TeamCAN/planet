import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { BallCollider, RapierRigidBody, RigidBody, useRapier } from "@react-three/rapier";
import { SNOWBALL_COLLISION_GROUPS } from "@/global/utils/physicsGroups";
import { snowballSettings } from "./constants";
import * as THREE from "three";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { useNetworkStore } from "@/features/network/usePeerNetwork";

const NETWORK_SYNC_INTERVAL = 50; // 20Hz

export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const rbRef = useRef<RapierRigidBody>(null!);
    const [radius, setRadius] = useState(snowballSettings.initialRadius);
    const lastPosition = useRef<Vector3 | null>(null);
    const syncElapsed = useRef(0);
    const myPeerIdRef = useRef(useNetworkStore.getState().myPeerId);
    const syncSnowballRef = useRef(useNetworkStore.getState().syncSnowball);

    useNetworkStore.subscribe((state) => {
        myPeerIdRef.current = state.myPeerId;
        syncSnowballRef.current = state.syncSnowball;
    });

    // Accumulated distance to calculate growth
    const distanceTraveled = useRef(0);

    useFrame((_, delta) => {
        if (!rbRef.current || !rapierWorld) return;

        // Koota 월드에서 플레이어 캐릭터 정보를 가져옵니다
        let playerPos: THREE.Vector3 | null = null;
        let playerUp: THREE.Vector3 | null = null;
        let playerRotation: THREE.Quaternion | null = null;

        kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
            if (ctrl.targetTranslation) {
                playerPos = new THREE.Vector3(ctrl.targetTranslation.x, ctrl.targetTranslation.y, ctrl.targetTranslation.z);
            } else {
                playerPos = new THREE.Vector3().copy(ctrl.position);
            }
            playerUp = new THREE.Vector3().copy(ctrl.up);
            playerRotation = ctrl.rigidBody.rotation() as unknown as THREE.Quaternion;
        });

        if (!playerPos || !playerUp || !playerRotation) return;

        // 플레이어 정면 방향으로 오프셋 계산 (행성 표면 평면 상에서)
        const zOffset = snowballSettings.pushOffset + radius;

        const horizontalOffset = new THREE.Vector3(0, 0, zOffset).applyQuaternion(playerRotation as THREE.Quaternion);
        const intendedPos = (playerPos as THREE.Vector3).clone().add(horizontalOffset);

        const downDirection = (playerUp as THREE.Vector3).clone().negate();
        const searchOrigin = intendedPos.clone().add((playerUp as THREE.Vector3).clone().multiplyScalar(5));

        const surfaceInfo = PhysicsService.getSurfaceInfo(
            rapierWorld,
            searchOrigin,
            downDirection,
            15,
            rbRef.current
        );

        let targetPos: THREE.Vector3;
        if (surfaceInfo) {
            targetPos = surfaceInfo.hitPoint.clone().add(surfaceInfo.hitNormal.clone().multiplyScalar(radius));
        } else {
            targetPos = intendedPos.clone();
        }

        rbRef.current.setNextKinematicTranslation(targetPos);
        rbRef.current.setNextKinematicRotation(playerRotation);

        if (lastPosition.current) {
            const distance = targetPos.distanceTo(lastPosition.current);

            if (distance > 0.001) {
                distanceTraveled.current += distance;

                const newRadius = Math.min(
                    snowballSettings.initialRadius + distanceTraveled.current * snowballSettings.growthFactor,
                    snowballSettings.maxRadius
                );

                if (newRadius !== radius) {
                    setRadius(newRadius);
                    useSnowballStore.getState().setRadius(newRadius);
                }
            }
        }

        lastPosition.current = targetPos.clone();

        // Network Sync (20Hz)
        syncElapsed.current += delta;
        if (syncElapsed.current * 1000 > NETWORK_SYNC_INTERVAL) {
            syncElapsed.current %= (NETWORK_SYNC_INTERVAL / 1000);

            const rot = playerRotation as THREE.Quaternion;
            const snowballData = {
                position: { x: targetPos.x, y: targetPos.y, z: targetPos.z },
                rotation: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
                radius,
            };

            if (myPeerIdRef.current) {
                useSnowballStore.getState().updateSnowball(myPeerIdRef.current, snowballData);
                syncSnowballRef.current?.(myPeerIdRef.current, snowballData.position, snowballData.rotation, radius);
            }
        }
    });

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
        >
            <BallCollider args={[radius]} collisionGroups={SNOWBALL_COLLISION_GROUPS} />

            {/* 시각적 메지는 물리 객체 중심에 위치 (이미 Translation으로 위치를 잡았으므로 오프셋 불필요) */}
            <mesh castShadow receiveShadow>
                <sphereGeometry args={[radius, 32, 32]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>
        </RigidBody>
    );
}

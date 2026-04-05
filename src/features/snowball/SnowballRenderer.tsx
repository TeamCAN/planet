import { useRef, useState, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { BallCollider, RapierRigidBody, RigidBody, useRapier } from "@react-three/rapier";
import { SNOWBALL_COLLISION_GROUPS } from "@/global/utils/physicsGroups";
import { snowballSettings } from "./constants";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import * as THREE from "three";

const NETWORK_SYNC_INTERVAL = 50; // 20Hz
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useControls } from "leva";
import { COLLISION_GROUPS } from "@/global/constants";


export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const rbRef = useRef<RapierRigidBody>(null!);
    const [radius, setRadius] = useState(snowballSettings.initialRadius);
    const lastPosition = useRef<Vector3 | null>(null);
    const syncElapsed = useRef(0);
    const myPeerIdRef = useRef(useNetworkStore.getState().myPeerId);
    const syncSnowballRef = useRef(useNetworkStore.getState().syncSnowball);

    const [controls, setControls] = useControls(() => ({
        rad: {
            value: snowballSettings.initialRadius,
            min: snowballSettings.initialRadius,
            max: snowballSettings.maxRadius,
            label: "Snowball Radius",
            editable: false,
        },
        movementSpeed: {
            value: useSnowballStore.getState().movementSpeed,
            min: 0,
            max: 50,
            step: 0.5,
            label: "Max Speed",
            onChange: (v) => {
                useSnowballStore.getState().setMovementSpeed(v);
            }
        },
        currentVelocity: {
            value: 0,
            label: "Current Vel",
            editable: false,
        },
        isColliding: {
            value: false,
            label: "Is Colliding",
            editable: false,
        },
        lastDamage: {
            value: 0,
            label: "Last Damage",
            editable: false,
        },
        kineticEnergy: {
            value: 0,
            label: "Kinetic Energy",
            editable: false,
        }
    }));

    const { rad } = controls;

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
    // 엔티티 관리용 이펙트
    useEffect(() => {
        if (!rbRef.current) return;

        // SnowballRef 트레이트가 포함된 엔티티 생성
        const entity = kootaWorld.spawn(SnowballRef({ rigidBody: rbRef.current }));

        return () => {
            entity.destroy();
        };
    }, [kootaWorld]);

    // 스토어 상태와 Leva 연동 (시스템에서 스토어를 업데이트하면 Leva UI에도 반영되도록)
    useEffect(() => {
        const unsubscribe = useSnowballStore.subscribe(
            (state) => {
                setControls({
                    rad: state.radius,
                    currentVelocity: Number(state.currentVelocity.toFixed(2)),
                    isColliding: state.isColliding,
                    lastDamage: Number(state.lastDamage.toFixed(4)),
                    kineticEnergy: Number(state.kineticEnergy.toFixed(2)),
                });
            }
        );
        return unsubscribe;
    }, [setControls]);

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
        >
            <BallCollider args={[radius]} sensor collisionGroups={SNOWBALL_COLLISION_GROUPS} />

            <mesh castShadow receiveShadow>
                <sphereGeometry args={[radius, 32, 32]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>

            <SnowballEffects radius={radius} />
        </RigidBody>
    );
}

// 가속/감속 효과를 위한 보조 컴포넌트
function SnowballEffects({ radius }: { radius: number }) {
    const isAccelerating = useSnowballStore(state => state.isAccelerating);
    const isDecelerating = useSnowballStore(state => state.isDecelerating);

    // 파티클/메쉬 이펙트로 가속(파란 오라)과 감속(주황 마찰) 표시
    return (
        <group>
            {isAccelerating && (
                <mesh scale={[radius * 1.2, radius * 1.2, radius * 1.2]}>
                    <sphereGeometry args={[1, 16, 16]} />
                    <meshBasicMaterial color="#aaddff" transparent opacity={0.3} wireframe />
                </mesh>
            )}
            {isDecelerating && (
                <mesh scale={[radius * 1.1, radius * 0.3, radius * 1.1]} position={[0, -radius * 0.8, 0]}>
                    <cylinderGeometry args={[1, 1, 1, 16]} />
                    <meshBasicMaterial color="#ffaa55" transparent opacity={0.6} wireframe={true} />
                </mesh>
            )}
        </group>
    );
}

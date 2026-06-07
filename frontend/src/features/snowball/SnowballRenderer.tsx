import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { BallCollider, RapierRigidBody, RigidBody, useRapier } from "@react-three/rapier";
import { snowballSettings } from "./constants";
import * as THREE from "three";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { NetworkRef } from "@/core/traits/NetworkRef";
import { SnowballRef, SnowballObject } from "@/core/traits/SnowballRef";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { SnowballHit } from "@/core/events/SnowballHit";
import { COLLISION_GROUPS } from "@/global/constants";
import type { Entity } from "koota";
import { SnowDepthField } from "@/features/planet/snow";

export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const rbRef = useRef<RapierRigidBody>(null!);
    const meshRef = useRef<THREE.Mesh>(null!);
    const radiusRef = useRef(snowballSettings.initialRadius);
    const lastPosition = useRef<Vector3 | null>(null);
    const distanceTraveled = useRef(0);

    // UUID: 이 눈덩이의 고유 ID (컴포넌트 생명주기 동안 고정)
    const snowballId = useRef(crypto.randomUUID());
    // SnowballRef ECS 엔티티 참조
    const snowballEntityRef = useRef<ReturnType<typeof kootaWorld.spawn> | null>(null);

    const myPeerId = useNetworkStore(state => state.peerId);

    // === SnowballRef 엔티티 스폰 ===
    useEffect(() => {
        if (!rbRef.current) return;
        const timeoutId = setTimeout(() => {
            snowballEntityRef.current = kootaWorld.spawn(
                SnowballRef(new SnowballObject(snowballId.current, rbRef.current))
            );
        }, 10);
        return () => {
            clearTimeout(timeoutId);
            snowballEntityRef.current?.destroy();
        };
    }, [kootaWorld]);

    useFrame(() => {
        if (!rbRef.current || !rapierWorld) return;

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

        const radius = radiusRef.current;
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

        SnowDepthField.update(targetPos);

        if (lastPosition.current) {
            const distance = targetPos.distanceTo(lastPosition.current);

            if (distance > 0.001) {
                const onSnow = SnowDepthField.hasSnowAt(targetPos);

                if (onSnow) {
                    SnowDepthField.stampTrail(lastPosition.current, targetPos, radiusRef.current);
                    distanceTraveled.current += distance;

                    const newRadius = Math.min(
                        snowballSettings.initialRadius + distanceTraveled.current * snowballSettings.growthFactor,
                        snowballSettings.maxRadius
                    );

                    if (newRadius !== radiusRef.current) {
                        radiusRef.current = newRadius;

                        // mesh scale 직접 업데이트 (리렌더링 없음)
                        if (meshRef.current) {
                            const scale = newRadius / snowballSettings.initialRadius;
                            meshRef.current.scale.setScalar(scale);
                        }

                        // collider radius 직접 업데이트 (리렌더링 없음)
                        if (rbRef.current.numColliders() > 0) {
                            rbRef.current.collider(0).setRadius(newRadius);
                        }

                        useSnowballStore.getState().setRadius(newRadius);
                        if (snowballEntityRef.current) {
                            const ref = snowballEntityRef.current.get(SnowballRef);
                            if (ref) ref.radius = newRadius;
                        }
                    }
                }
            }
        }

        lastPosition.current = targetPos.clone();
    });

    const handleCollisionEnter = ({ other }: { other: { rigidBodyObject?: { userData?: unknown } | null } }) => {
        const targetPeerId = (other.rigidBodyObject?.userData as { peerId?: string } | undefined)?.peerId ?? '';
        const pos = rbRef.current.translation();

        // 공격자(로컬 플레이어) 엔티티 조회
        let ownerEntity: Entity | null = null;
        kootaWorld.query(IsPlayer).updateEach((_, entity) => {
            ownerEntity = entity;
        });

        // 피격자(원격 플레이어) 엔티티 조회 — peerId 일치 여부로 찾기
        let targetEntity: Entity | null = null;
        if (targetPeerId) {
            kootaWorld.query(NetworkRef).updateEach(([netRef], entity) => {
                if (netRef.peerId === targetPeerId) {
                    targetEntity = entity;
                }
            });
        }

        kootaWorld.spawn(
            SnowballHit({
                ownerEntity,
                targetEntity,
                hitPosition: { x: pos.x, y: pos.y, z: pos.z },
                impactRadius: radiusRef.current,
                timestamp: Date.now(),
                ownerProcessed: false,
                targetProcessed: targetEntity === null,
            })
        );
    };

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
            onCollisionEnter={handleCollisionEnter}
            // userData: 상대방의 눈덩이가 이쪽을 식별할 때 사용
            userData={{ snowballId: snowballId.current, ownerPeerId: myPeerId }}
        >
            <BallCollider args={[snowballSettings.initialRadius]} collisionGroups={COLLISION_GROUPS.SNOWBALL} />

            <mesh ref={meshRef} castShadow receiveShadow>
                <sphereGeometry args={[snowballSettings.initialRadius, 32, 32]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>
        </RigidBody>
    );
}

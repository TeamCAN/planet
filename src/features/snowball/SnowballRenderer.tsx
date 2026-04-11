import { useRef, useState } from "react";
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
import { PhysicsService } from "@/global/utils/PhysicsService";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { SnowballHit } from "@/core/events/SnowballHit";
import type { Entity } from "koota";

export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const rbRef = useRef<RapierRigidBody>(null!);
    const [radius, setRadius] = useState(snowballSettings.initialRadius);
    const lastPosition = useRef<Vector3 | null>(null);

    // Accumulated distance to calculate growth
    const distanceTraveled = useRef(0);

    useFrame(() => {
        if (!rbRef.current || !rapierWorld) return;

        // Koota 월드에서 플레이어 캐릭터 정보를 가져옵니다
        let playerPos: THREE.Vector3 | null = null;
        let playerUp: THREE.Vector3 | null = null;
        let playerRotation: THREE.Quaternion | null = null;

        kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
            // 끊김 현상 해결: 1프레임 뒤쳐지는 것을 막기 위해 다음 물리 단계의 예상 위치를 사용합니다.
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
        
        // 1. 먼저 수평 위치를 계산합니다.
        const horizontalOffset = new THREE.Vector3(0, 0, zOffset).applyQuaternion(playerRotation as THREE.Quaternion);
        const intendedPos = (playerPos as THREE.Vector3).clone().add(horizontalOffset);

        // 2. 울퉁불퉁한 지붕 대응: 중심으로부터 위쪽에서 아래쪽(행성 중심 방향)으로 레이를 쏴서 지면을 찾습니다.
        const downDirection = (playerUp as THREE.Vector3).clone().negate();
        const searchOrigin = intendedPos.clone().add((playerUp as THREE.Vector3).clone().multiplyScalar(5)); // 5유닛 위에서 발사
        
        const surfaceInfo = PhysicsService.getSurfaceInfo(
            rapierWorld,
            searchOrigin,
            downDirection,
            15, // 충분한 거리
            rbRef.current // 눈덩이 자신은 제외
        );

        let targetPos: THREE.Vector3;
        if (surfaceInfo) {
            // 정확한 지면 지점으로부터 법선 방향(위쪽)으로 반지름만큼 띄웁니다.
            targetPos = surfaceInfo.hitPoint.clone().add(surfaceInfo.hitNormal.clone().multiplyScalar(radius));
        } else {
            // 레이캐스트 실패 시 차선책 (부드러운 구체 지형 가정)
            targetPos = intendedPos.clone(); 
        }

        // 물리 객체 이동
        rbRef.current.setNextKinematicTranslation(targetPos);
        // 물리 객체의 회전은 플레이어의 회전을 따라가도록 함 (공전 방향 유지)
        rbRef.current.setNextKinematicRotation(playerRotation);

        if (lastPosition.current) {
            const distance = targetPos.distanceTo(lastPosition.current);

            if (distance > 0.001) { // 미세한 진동 무시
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
                impactRadius: radius,
                timestamp: Date.now(),
                ownerProcessed: false,
                // 피격 대상이 없으면 방어 처리를 건너뛰도록 미리 완료 처리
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
        >
            <BallCollider args={[radius]} />

            {/* 시각적 메지는 물리 객체 중심에 위치 (이미 Translation으로 위치를 잡았으므로 오프셋 불필요) */}
            <mesh castShadow receiveShadow>
                <sphereGeometry args={[radius, 32, 32]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>
        </RigidBody>
    );
}

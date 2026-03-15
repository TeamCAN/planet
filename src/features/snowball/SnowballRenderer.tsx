import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { BallCollider, RapierRigidBody, RigidBody, useRapier } from "@react-three/rapier";
import type { IntersectionEnterPayload } from "@react-three/rapier";
import { snowballSettings } from "./constants";
import * as THREE from "three";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { useControls } from "leva";

export default function SnowballRenderer() {
    const kootaWorld = useWorld();
    const { world: rapierWorld } = useRapier();
    const rbRef = useRef<RapierRigidBody>(null!);
    const [{ radius }, setRadius] = useControls(() => ({
      radius: {
        value: snowballSettings.initialRadius,
        min: snowballSettings.initialRadius,
        max: snowballSettings.maxRadius,
        label: "Snowball Radius",
        editable: false, // UI에서 직접 수정하지 못하게 하려면 추가
      },
    }));
    const lastPosition = useRef<Vector3 | null>(null);


    // Accumulated distance to calculate growth
    const distanceTraveled = useRef(0);

    const handleCollision = (payload: IntersectionEnterPayload) => {
        // 충돌한 대상이 'snowballObstacle'이라는 userData를 가졌을 때만 반응
        const colliderUserData = payload.other.rigidBody?.userData;
        if (colliderUserData && (colliderUserData as any).isSnowballObstacle) {
            
            // 1. 눈덩이 크기 대폭 감소 (물리량 감소)
            const currentRadius = useSnowballStore.getState().radius;
            const newRadius = Math.max(snowballSettings.initialRadius, currentRadius - 1.0); // 1.0 유닛 감소
            
            setRadius({ radius: newRadius });
            useSnowballStore.getState().setRadius(newRadius);
            distanceTraveled.current = 0; // 누적 거리도 초기화
        }
    };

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
            // 레이캐스트가 부딪힌 대상이 '눈덩이 장애물'인지 확인
            const surfaceUserData = surfaceInfo.collider.parent()?.userData;
            if (surfaceUserData && (surfaceUserData as any).isSnowballObstacle) {
                // 장애물 위를 지면으로 인식해 올라타는 현상 방지: 그냥 목표 높이(수평) 유지
                targetPos = intendedPos.clone();
            } else {
                // 정상적인 지면일 경우, 정확한 지면 지점으로부터 법선 방향(위쪽)으로 반지름만큼 띄웁니다.
                targetPos = surfaceInfo.hitPoint.clone().add(surfaceInfo.hitNormal.clone().multiplyScalar(radius));
            }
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
                    setRadius({radius: newRadius});
                    useSnowballStore.getState().setRadius(newRadius);
                }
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
            {/* 충돌 감지를 위해 sensor 속성을 켜고 이벤트를 연결합니다. */}
            <BallCollider args={[radius]} sensor onIntersectionEnter={handleCollision} />

            {/* 시각적 본체 메쉬 */}
            <mesh castShadow receiveShadow>
                <sphereGeometry args={[radius, 32, 32]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
            </mesh>
            
            {/* 이펙트 컴포넌트 마운트 */}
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
                    <meshBasicMaterial color="#ffaa55" transparent opacity={0.6} wireframe={true}/>
                </mesh>
            )}
        </group>
    );
}

import { useEffect, useRef } from "react";
import { BallCollider, RigidBody } from "@react-three/rapier";
import type { IntersectionEnterPayload, RapierRigidBody } from "@react-three/rapier";
import { snowballSettings } from "./constants";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useControls } from "leva";
import { COLLISION_GROUPS } from "@/global/constants";


export default function SnowballRenderer() {
    const world = useWorld();
    const rbRef = useRef<RapierRigidBody>(null!);
    
    const [{ radius }, setRadius] = useControls(() => ({
      radius: {
        value: snowballSettings.initialRadius,
        min: snowballSettings.initialRadius,
        max: snowballSettings.maxRadius,
        label: "Snowball Radius",
        editable: false,
      },
    }));

    // 엔티티 관리용 이펙트
    useEffect(() => {
        if (!rbRef.current) return;
        
        // SnowballRef 트레이트가 포함된 엔티티 생성
        const entity = world.spawn(SnowballRef({ rigidBody: rbRef.current }));

        return () => {
            entity.destroy();
        };
    }, [world]);

    // 스토어 상태와 Leva 연동 (시스템에서 스토어를 업데이트하면 Leva UI에도 반영되도록)
    useEffect(() => {
        const unsubscribe = useSnowballStore.subscribe(
            (state) => {
                setRadius({ radius: state.radius });
            }
        );
        return unsubscribe;
    }, [setRadius]);

    const handleCollision = (payload: IntersectionEnterPayload) => {
        const otherCollider = payload.other.collider;
        if (!otherCollider) return;
        
        // Rapier membership 확인 (OBSTACLE은 0x0008 << 16)
        const membership = (otherCollider.collisionGroups() >> 16) & 0xffff;
        
        if (membership & 0x0008) {
            const currentRadius = useSnowballStore.getState().radius;
            const newRadius = Math.max(snowballSettings.initialRadius, currentRadius - 1.0);
            
            useSnowballStore.getState().setRadius(newRadius);
        }
    };

    return (
        <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            colliders={false}
        >
            <BallCollider 
                args={[radius]} 
                sensor 
                onIntersectionEnter={handleCollision}
                collisionGroups={COLLISION_GROUPS.SNOWBALL}
            />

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
                    <meshBasicMaterial color="#ffaa55" transparent opacity={0.6} wireframe={true}/>
                </mesh>
            )}
        </group>
    );
}

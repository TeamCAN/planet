import { useRef, useState, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { BallCollider, RapierRigidBody, RigidBody, useRapier } from "@react-three/rapier";
import { SNOWBALL_COLLISION_GROUPS } from "@/global/utils/physicsGroups";
import { snowballSettings } from "./constants";
import { useSnowballStore } from "./stores/useSnowballStore";
import { useWorld } from "koota/react";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useControls } from "leva";
import { COLLISION_GROUPS } from "@/global/constants";


export default function SnowballRenderer() {
    const world = useWorld();
    const rbRef = useRef<RapierRigidBody>(null!);

    const [controls, setControls] = useControls(() => ({
        radius: {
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

    const { radius } = controls;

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
                setControls({
                    radius: state.radius,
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

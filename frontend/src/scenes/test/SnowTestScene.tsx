import PlayerRenderer from "@/features/player/PlayerRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import { BallCollider, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three"
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import { COLLISION_GROUPS } from "@/global/constants";
import { ItemSpawner } from "@/features/items/components/ItemSpawner";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import {PhysicsWrapper} from "@/global/components/PhysicsWrapper";

// Test scene for snowball throwing/collision against fixed obstacle spheres on the planet.
export default function SnowTestScene() {
    const lightRef = useRef(null!);
    useHelper(lightRef, THREE.DirectionalLightHelper, 1);
    return <>
        <PhysicsWrapper>
            <SphericalGravitySystem gravityStrength={9.81} />
            <WorldTick />
            <PhysicsTick />
            <PlayerRenderer position={[0, planetSettings.radius + 1.1, 0]}>
                <SnowballRenderer />
            </PlayerRenderer>
            <SphereRenderer radius={planetSettings.radius} />
            <ItemSpawner />
            {/* 테스터용 거대 눈덩이 장애물 (파란색) */}
            <RigidBody
                type="fixed"
                position={[10, planetSettings.radius + 2, 20]}
                colliders={false}
                collisionGroups={COLLISION_GROUPS.OBSTACLE}
            >
                <BallCollider args={[5]} />
                <mesh receiveShadow castShadow>
                    <sphereGeometry args={[5]} />
                    <meshStandardMaterial
                        color={"#4488ff"}
                        emissive={"#112244"}
                        roughness={0.2}
                        metalness={0.8}
                    />
                </mesh>
            </RigidBody>

            {/* 테스트용 작은 눈덩이 장애물 (초록색) */}
            <RigidBody
                type="fixed"
                position={[-5, planetSettings.radius + 1, -10]}
                colliders={false}
                collisionGroups={COLLISION_GROUPS.OBSTACLE}
            >
                <BallCollider args={[1]} />
                <mesh receiveShadow castShadow>
                    <sphereGeometry args={[1]} />
                    <meshStandardMaterial color={"#44ff88"} />
                </mesh>
            </RigidBody>
        </PhysicsWrapper>
        <ambientLight color={"white"} intensity={3} />
    </>
}

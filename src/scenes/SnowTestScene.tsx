import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { BallCollider, Physics, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three"
import SnowballRenderer from "@/features/snowball/SnowballRenderer";

export default function SnowTestScene() {
    const lightRef = useRef(null!);
    useHelper(lightRef, THREE.DirectionalLightHelper, 1);
    return <>
        <Physics
            gravity={[0, 0, 0]}
            interpolate={true}
            debug={true}
        >
            <SphericalGravitySystem gravityStrength={9.81} />
            <WorldTick />
            <CameraRenderer />
            <PlayerRenderer position={[0, planetSettings.radius + 1.1, 0]}>
                <SnowballRenderer />
            </PlayerRenderer>
            <SphereRenderer radius={planetSettings.radius} />
            <RigidBody type="dynamic" position={[0, planetSettings.radius + 10, 20]} colliders={false}>
                <BallCollider args={[5]} />
                <mesh receiveShadow castShadow>
                    <sphereGeometry args={[5]} />
                    <meshStandardMaterial color={"#ddd"} side={2} />
                </mesh>
            </RigidBody>
            <RigidBody type="dynamic" position={[0, planetSettings.radius + 10, 20]}>
                <mesh receiveShadow castShadow>
                    <boxGeometry />
                    <meshStandardMaterial color={"#ddd"} side={2} />
                </mesh>
            </RigidBody>
        </Physics>
        <ambientLight color={"white"} intensity={3} />
    </>
}

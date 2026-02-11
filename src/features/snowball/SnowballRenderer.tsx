import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh, Vector3 } from "three";
import { BallCollider } from "@react-three/rapier";
import { snowballSettings } from "./constants";
import * as THREE from "three";
import { useSnowballStore } from "./stores/useSnowballStore";

export default function SnowballRenderer() {
    const meshRef = useRef<Mesh>(null);
    const anchorRef = useRef<THREE.Group>(null);
    const [radius, setRadius] = useState(snowballSettings.initialRadius);
    const lastPosition = useRef<Vector3 | null>(null);


    // Accumulated distance to calculate growth
    const distanceTraveled = useRef(0);

    useFrame(() => {
        if (!anchorRef.current || !meshRef.current) return;

        // Get current world position of the anchor (the point attached to the player)
        // This avoids the feedback loop where growth moves the mesh, which would count as movement.
        const currentPos = new Vector3();
        anchorRef.current.getWorldPosition(currentPos);

        if (lastPosition.current) {
            // Calculate distance moved this frame
            const distance = currentPos.distanceTo(lastPosition.current);

            // Update growth
            if (distance > 0) {
                distanceTraveled.current += distance;

                // Calculate new radius based on distance
                const newRadius = Math.min(
                    snowballSettings.initialRadius + distanceTraveled.current * snowballSettings.growthFactor,
                    snowballSettings.maxRadius
                );

                if (newRadius !== radius) {
                    setRadius(newRadius);
                    useSnowballStore.getState().setRadius(newRadius);
                }

                // Rotate mesh to simulate rolling
                // Simple visual rolling effect: rotate around local X axis
                const rotationAngle = distance / radius;
                meshRef.current.rotateX(rotationAngle);
            }
        }

        lastPosition.current = currentPos.clone();
    });

    // Calculate position offset to keep it in front of player
    const zOffset = snowballSettings.pushOffset + radius;
    // Player center is at Y=1.0 (Capsule halfHeight 0.5 + radius 0.5 = 1.0 from ground)
    // Snowball radius R. Center needs to be at Y=R.
    // Relative Y = R - 1.0.
    let yOffset = radius - 1.0;
    return (
        <group ref={anchorRef}>
            {/* 
                Update Collider position directly. 
                Using a 'key' here forces Rapier to re-mount the collider when radius/position changes,
                which is often necessary for dynamic colliders inside a RigidBody.
            */}
            <BallCollider
                key={`snowball-collider-${radius.toFixed(2)}`}
                args={[radius]}
                position={[0, yOffset, zOffset]}
            />

            {/* Visual Mesh with rotation */}
            <group position={[0, yOffset, zOffset]}>
                <mesh ref={meshRef} castShadow receiveShadow>
                    <sphereGeometry args={[radius, 32, 32]} />
                    <meshStandardMaterial color="#ffffff" roughness={0.8} />
                </mesh>
            </group>
        </group>
    );
}

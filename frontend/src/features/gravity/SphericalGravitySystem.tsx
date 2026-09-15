import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RapierRigidBody, useRapier } from "@react-three/rapier";
import useUpdatePlayerUpVector from "@/core/systems/updatePlayerUpVector";

// Reused scratch vectors to avoid allocating new Vector3 instances every frame
const _pos = new THREE.Vector3();
const _forceDir = new THREE.Vector3();

export interface GravityProps {
  gravityStrength?: number;
  active?: boolean;
}

// Applies a gravity impulse pulling every dynamic rigid body toward the world origin,
// simulating gravity on a spherical planet where "down" always points to the center
export default function SphericalGravitySystem({ gravityStrength = 9.81, active = true }: GravityProps) {
  const { world } = useRapier();

  // Keep the player's up-vector aligned with the planet's surface normal
  useUpdatePlayerUpVector(active);
  useFrame((_, delta) => {
    if (!active) return;
    world.forEachRigidBody((body: RapierRigidBody) => {
      // Skip non-dynamic bodies (e.g. fixed/kinematic), only dynamic bodies need gravity
      if (body.bodyType() !== 0) return;

      const translation = body.translation();
      _pos.set(translation.x, translation.y, translation.z);

      // (0, 0, 0) 방향
      _forceDir.copy(_pos).normalize().negate();

      const mass = body.mass();
      // Scale force by gravity strength, body mass, and frame delta for frame-rate independence
      const force = _forceDir.multiplyScalar(gravityStrength * mass * delta);

      // Push the body toward the planet center this frame
      body.applyImpulse(force, true);
    });
  });

  return null;
};

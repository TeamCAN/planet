import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RapierRigidBody, useRapier } from "@react-three/rapier";
import updatePlayerUpVector from "@/core/systems/updatePlayerUpVector";

const _pos = new THREE.Vector3();
const _forceDir = new THREE.Vector3();

export interface GravityProps {
  gravityStrength?: number;
}

export default function SphericalGravitySystem({ gravityStrength = 9.81 } : GravityProps) {
  const { world } = useRapier();

  updatePlayerUpVector();
  useFrame((_, delta) => {
    world.forEachRigidBody((body: RapierRigidBody) => {
      if (body.bodyType() !== 0) return; 

      const translation = body.translation();
      _pos.set(translation.x, translation.y, translation.z);
      
      // (0, 0, 0) 방향
      _forceDir.copy(_pos).normalize().negate();
      
      const mass = body.mass();
      const force = _forceDir.multiplyScalar(gravityStrength * mass * delta);
      
      body.applyImpulse(force, true);
    });
  });

  return null;
};

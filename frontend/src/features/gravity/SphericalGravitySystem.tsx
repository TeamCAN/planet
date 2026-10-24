import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import useUpdatePlayerUpVector from "@/core/systems/updatePlayerUpVector";
import { applySphericalGravity } from './applySphericalGravity';
import { recordCpuCounter } from '@/global/utils/cpuFrameProfiler';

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
    recordCpuCounter('Gravity active dynamic bodies', applySphericalGravity(world, delta, gravityStrength));
  });

  return null;
};

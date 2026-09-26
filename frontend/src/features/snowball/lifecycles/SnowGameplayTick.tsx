import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { useRapier } from "@react-three/rapier";
import { processDefensiveHit } from "@/features/snowball/systems/processDefensiveHit";
import { processOffensiveHit } from "@/features/snowball/systems/processOffensiveHit";
import { updateSnowballSystem } from "@/core/systems/updateSnowballSystem";
import { MAX_FRAME_DELTA } from "@/global/constants";
import { canPerformNetworkActivity } from '@/features/network/stores/useNetworkStore';

export default function SnowGameplayTick() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, MAX_FRAME_DELTA);
    if (canPerformNetworkActivity()) updateSnowballSystem(world, rapierWorld, delta);
    processOffensiveHit(world);
    processDefensiveHit(world);
  }, -2);

  return null;
}

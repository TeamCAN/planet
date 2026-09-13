import { useWorld } from "koota/react";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { updateSnowballSystem } from "@/core/systems/updateSnowballSystem";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useSkipUnfocusedFrame } from "../hooks/useSkipUnfocusedFrame";
import { usePlayerDeathStore } from "@/features/player/death";
import { MAX_FRAME_DELTA } from "@/global/constants";

// Lifecycle component driving player movement and snowball physics updates each frame
export default function WorldTick({ active = true }: { active?: boolean }) {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const skipNextFrameRef = useSkipUnfocusedFrame();

  useFrame((_, rawDelta) => {
    if (!active) return;
    // Skip the first frame after regaining tab focus to avoid a large delta spike
    if (skipNextFrameRef.current) {
      skipNextFrameRef.current = false;
      return;
    }
    if (usePlayerDeathStore.getState().status === 'dead') return;

    // Clamp hitch frames so a stutter doesn't dump seconds of elapsed time into
    // one update (e.g. instantly growing the snowball via rollingTime)
    const delta = Math.min(rawDelta, MAX_FRAME_DELTA);

    updatePlayerMovement(world, rapierWorld, delta);
    updateSnowballSystem(world, rapierWorld, delta);
  }, -100);


  return null;
}

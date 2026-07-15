import { useWorld } from "koota/react";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { updateSnowballSystem } from "@/core/systems/updateSnowballSystem";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useSkipUnfocusedFrame } from "../hooks/useSkipUnfocusedFrame";
import { usePlayerDeathStore } from "@/features/player/death";

// Lifecycle component driving player movement and snowball physics updates each frame
export default function WorldTick() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const skipNextFrameRef = useSkipUnfocusedFrame();

  useFrame((_, delta) => {
    // Skip the first frame after regaining tab focus to avoid a large delta spike
    if (skipNextFrameRef.current) {
      skipNextFrameRef.current = false;
      return;
    }
    if (usePlayerDeathStore.getState().status === 'dead') return;

    updatePlayerMovement(world, delta);
    updateSnowballSystem(world, rapierWorld, delta);
  }, -100);


  return null;
}

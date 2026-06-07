import { useWorld } from "koota/react";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { updateSnowballSystem } from "@/core/systems/updateSnowballSystem";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useSkipUnfocusedFrame } from "../hooks/useSkipUnfocusedFrame";

export default function WorldTick() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const skipNextFrameRef = useSkipUnfocusedFrame();

  useFrame((_, delta) => {
    if (skipNextFrameRef.current) {
      skipNextFrameRef.current = false;
      return;
    }
    updatePlayerMovement(world, delta);
    updateSnowballSystem(world, rapierWorld, delta);
  }, -100);


  return null;
}
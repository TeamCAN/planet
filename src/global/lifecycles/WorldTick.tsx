import { useWorld } from "koota/react";
import { useFrame } from "@react-three/fiber";
import { useInputListener } from "@/features/player/hooks/useInputListener";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { updateBasicCameraPosition } from "@/core/systems/updateBasicCameraPosition";
import { updateDebugCameraPosition } from "@/core/systems/updateDebugCameraPosition";

export default function WorldTick () {
  const world = useWorld();
  
  useInputListener();

  useFrame((_, delta) => {
    updatePlayerMovement(world, delta);
    updateBasicCameraPosition(world, delta);
    updateDebugCameraPosition(world, delta);
  });

  return null;
}
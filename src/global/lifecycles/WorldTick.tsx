import { useWorld } from "koota/react";
import { updateCameraPosition } from "@/core/systems/updateCameraPosition";
import { useFrame } from "@react-three/fiber";
import { useInputListener } from "@/features/player/hooks/useInputListener";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";

export default function WorldTick () {
  const world = useWorld();
  
  useInputListener();

  useFrame((_, delta) => {
    updatePlayerMovement(world, delta);
    updateCameraPosition(world, delta);
  });

  return null;
}
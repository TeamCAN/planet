import { useWorld } from "koota/react";
import { updateCameraPosition } from "@/core/systems/updateCameraPosition";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { useFrame } from "@react-three/fiber";
import { useInputListener } from "@/features/player/hooks/useInputListener";
import { updatePlanetObjectSystem } from "@/core/systems/updatePlanetSnapSystem";
import { planetSettings } from "@/global/constants";

export default function WolrdTick () {
  const world = useWorld();
  
  useInputListener();

  useFrame((_, delta) => {
    updatePlanetObjectSystem(world, planetSettings.radius);
    updatePlayerMovement(world, delta);
    updateCameraPosition(world, delta);
  });

  return null;
}
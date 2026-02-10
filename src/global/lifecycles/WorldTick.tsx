import { useWorld } from "koota/react";
import { updateCameraPosition } from "@/core/systems/updateCameraPosition";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { useFrame } from "@react-three/fiber";
import { useInputListener } from "@/features/player/hooks/useInputListener";
import { updatePlanetSnapSystem } from "@/core/systems/updatePlanetSnapSystem";
import { planetSettings } from "@/global/constants";
import { TriplexContext } from "@/TriplexProvider";
import React from "react";

export default function WolrdTick () {
  const world = useWorld();
  const triplexContext = React.useContext(TriplexContext);
  
  useInputListener();

  useFrame((_, delta) => {
    if (triplexContext.isTriplex) updatePlanetSnapSystem(world, planetSettings.radius);
    
    updatePlayerMovement(world, delta);
    updateCameraPosition(world, delta);
  });

  return null;
}
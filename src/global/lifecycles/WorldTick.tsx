import { useWorld } from "koota/react";
import { updateCameraPosition } from "@/core/systems/updateCameraPosition";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { useFrame } from "@react-three/fiber";
import { useInputListener } from "@/features/player/hooks/useInputListener";
import { updatePlanetSnapSystem } from "@/core/systems/updatePlanetSnapSystem";
import { TriplexContext } from "@/TriplexProvider";
import React from "react";
import { useRapier } from "@react-three/rapier";

export default function WorldTick () {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const triplexContext = React.useContext(TriplexContext);
  
  useInputListener();
  
  useFrame((_, delta) => {
    if (triplexContext.isTriplex) updatePlanetSnapSystem(world, rapierWorld);
    // updatePlanetSnapSystem(world, rapierWorld);
    updatePlayerMovement(world, delta);
    updateCameraPosition(world, delta);
  });

  return null;
}
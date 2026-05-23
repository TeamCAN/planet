import { useWorld } from "koota/react";
import { updateBasicCameraPosition } from "@/core/systems/updateBasicCameraPosition";
import { updateDebugCameraPosition } from "@/core/systems/updateDebugCameraPosition";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { updateSnowballSystem } from "@/core/systems/updateSnowballSystem";
import { useFrame } from "@react-three/fiber";
import { useInputListener } from "@/features/player/hooks/useInputListener";
import { updatePlanetSnapSystem } from "@/core/systems/updatePlanetSnapSystem";
import { processOffensiveHit } from "@/features/snowball/systems/processOffensiveHit";
import { processDefensiveHit } from "@/features/snowball/systems/processDefensiveHit";
import { TriplexContext } from "@/TriplexProvider";
import React from "react";
import { useAfterPhysicsStep, useRapier } from "@react-three/rapier";

export default function WorldTick() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const triplexContext = React.useContext(TriplexContext);

  useAfterPhysicsStep((steppedWorld) => {
    updatePlanetSnapSystem(world, steppedWorld);
  });

  if (triplexContext.isTriplex) {
    return null;
  }

  useInputListener();

  useFrame((_, delta) => {
    updatePlayerMovement(world, delta);
    updateSnowballSystem(world, rapierWorld, delta);
    updateBasicCameraPosition(world, delta);
    updateDebugCameraPosition(world, delta);
    processOffensiveHit(world);
    processDefensiveHit(world);
  });


  return null;
}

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
import { TriplexContext } from "@/TriplexContext";
import React from "react";
import { useSkipUnfocusedFrame } from "@/global/hooks/useSkipUnfocusedFrame";
import { useAfterPhysicsStep, useRapier } from "@react-three/rapier";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

export default function WorldTick() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const triplexContext = React.useContext(TriplexContext);
  const skipNextFrameRef = useSkipUnfocusedFrame();
  

  useAfterPhysicsStep((steppedWorld) => {
    updatePlanetSnapSystem(world, steppedWorld);
  });

  if (triplexContext.isTriplex) {
    return null;
  }

  useInputListener();

  useFrame((_, delta) => {
    if (skipNextFrameRef.current) {
      skipNextFrameRef.current = false;
      return;
    }
    
    if (useCameraStore.getState().isDebugCamera) {
      updateDebugCameraPosition(world, delta);
    } else {
      updateBasicCameraPosition(world, delta);
    }
    processOffensiveHit(world);
    processDefensiveHit(world);
  });


  return null;
}

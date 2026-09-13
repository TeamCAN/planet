import { useWorld } from "koota/react";
import { updateBasicCameraPosition } from "@/core/systems/updateBasicCameraPosition";
import { updateDebugCameraPosition } from "@/core/systems/updateDebugCameraPosition";
import { useFrame } from "@react-three/fiber";
import { useInputListener } from "@/features/player/hooks/useInputListener";
import { updatePlanetSnapSystem } from "@/core/systems/updatePlanetSnapSystem";
import { processOffensiveHit } from "@/features/snowball/systems/processOffensiveHit";
import { processDefensiveHit } from "@/features/snowball/systems/processDefensiveHit";
import { TriplexContext } from "@/TriplexContext";
import React from "react";
import { useSkipUnfocusedFrame } from "@/global/hooks/useSkipUnfocusedFrame";
import { useAfterPhysicsStep } from "@react-three/rapier";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { updatePlanetLightBounceSystem } from "@/core/systems/updatePlanetLightBounceSystem";

// Lifecycle component driving camera updates, input, and snowball hit processing each frame
export default function WorldTick({ active = true }: { active?: boolean }) {
  const world = useWorld();
  const triplexContext = React.useContext(TriplexContext);
  const skipNextFrameRef = useSkipUnfocusedFrame();


  // Snap entities onto the planet surface right after each physics step
  useAfterPhysicsStep((steppedWorld) => {
    if (!active) return;
    updatePlanetSnapSystem(world, steppedWorld);
  });

  // Skip input/frame handling entirely when running inside the Triplex editor
  if (triplexContext.isTriplex) {
    return null;
  }

  useInputListener(active);

  useFrame((_, delta) => {
    if (!active) return;
    updatePlanetLightBounceSystem(world);

    // Skip the first frame after regaining tab focus to avoid a large delta spike
    if (skipNextFrameRef.current) {
      skipNextFrameRef.current = false;
      return;
    }

    // Update the camera using debug controls or the normal follow camera depending on mode
    if (useCameraStore.getState().isDebugCamera) {
      updateDebugCameraPosition(world, delta);
    } else {
      updateBasicCameraPosition(world, delta);
    }
    processOffensiveHit(world);
    processDefensiveHit(world);
  }, -3);


  return null;
}

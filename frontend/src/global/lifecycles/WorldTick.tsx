import { markPoseStage } from '@/global/utils/poseTelemetry';
import { isCpuFrameProfilerActive } from '@/global/utils/cpuFrameProfiler';
import { FRAME_PRIORITY } from "@/global/framePriorities";
import { useWorld } from "koota/react";
import { updateBasicCameraPosition } from "@/core/systems/updateBasicCameraPosition";
import { updateDebugCameraPosition } from "@/core/systems/updateDebugCameraPosition";
import { updateTpsAimSystem } from "@/core/systems/updateTpsAimSystem";
import { useFrame } from "@react-three/fiber";
import { useInputListener } from "@/features/player/hooks/useInputListener";
import { updatePlanetSnapSystem } from "@/core/systems/updatePlanetSnapSystem";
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

  useInputListener(active && !triplexContext.isTriplex);

  useFrame((_, delta) => {
    if (triplexContext.isTriplex) return;
    // Material setup belongs to loading too. Injecting the final graph only
    // when gameplay activates invalidates the shaders prepared for landing.
    updatePlanetLightBounceSystem(world);
    if (!active) return;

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
    updateTpsAimSystem(world);
    const camera = useCameraStore.getState().basicCameraRef;
    if (camera && isCpuFrameProfilerActive()) markPoseStage('camera', 'look', [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov]);
  }, FRAME_PRIORITY.camera);


  return null;
}

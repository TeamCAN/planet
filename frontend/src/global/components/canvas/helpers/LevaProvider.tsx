import { useDebugCameraLeva } from "@/global/hooks/leva/useDebugCameraLeva";
import { usePostprocessingLeva } from "@/global/hooks/leva/usePostprocessingLeva";
import { useSceneManagerLeva } from "@/global/hooks/leva/useSceneManagerLeva";
import { useSceneMonitorLeva } from "@/global/hooks/leva/useSceneMonitorLeva";
import { useControls } from "leva";
import React from "react";
import { LevaContext } from "./LevaContext";

export default function LevaProvider({ children }: { children: React.ReactNode; }) {
  const { isDebugCameraActive: isDebugCameraActive, speed: _ , showCulling: showCulling } = useDebugCameraLeva();
  const { isSceneMonitorActive: isSceneMonitorActive } = useSceneMonitorLeva();
  const { isPostprocessingActive: isPostprocessingActive } = usePostprocessingLeva();
  useSceneManagerLeva();

  const { collider } = useControls({ collider: false });

  return(
    <LevaContext.Provider value={{debugCamera: isDebugCameraActive, collider, sceneMonitor: isSceneMonitorActive, postprocessing: isPostprocessingActive, showCulling: showCulling}}>
      {children}
    </LevaContext.Provider>
  );
}
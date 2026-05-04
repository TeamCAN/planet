import { useDebugCameraLeva } from "@/global/hooks/leva/useDebugCameraLeva";
import { usePostprocessingLeva } from "@/global/hooks/leva/usePostprocessingLeva";
import { useSceneManagerLeva } from "@/global/hooks/leva/useSceneManagerLeva";
import { useSceneMonitorLeva } from "@/global/hooks/leva/useSceneMonitorLeva";
import { useControls } from "leva";
import { createContext } from "react";
import React from "react";

export const LevaContext = createContext({debugCamera: false, collider: false, currentSceneName: "GAME", sceneMonitor: false, postprocessing: true, showCulling: true});

export default function LevaProvider({ children }: { children: React.ReactNode; }) {
  const { isDebugCameraActive: isDebugCameraActive, speed: _ , showCulling: showCulling } = useDebugCameraLeva();
  const { isSceneMonitorActive: isSceneMonitorActive } = useSceneMonitorLeva();
  const { isPostprocessingActive: isPostprocessingActive } = usePostprocessingLeva();
  const { currentScene: scene } = useSceneManagerLeva();

  const { collider } = useControls({ collider: false });

  return(
    <LevaContext.Provider value={{debugCamera: isDebugCameraActive, collider, currentSceneName: scene, sceneMonitor: isSceneMonitorActive, postprocessing: isPostprocessingActive, showCulling: showCulling}}>
      {children}
    </LevaContext.Provider>
  );
}
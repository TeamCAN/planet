import { useDebugCameraLeva } from "@/global/hooks/leva/useDebugCameraLeva";
import { usePostprocessingLeva } from "@/global/hooks/leva/usePostprocessingLeva";
import { useSceneManagerLeva } from "@/global/hooks/leva/useSceneManagerLeva";
import { useSnowballLeva } from "@/global/hooks/leva/useSnowballLeva";
import { Leva, useControls } from "leva";
import { createContext } from "react";
import React from "react";

export const LevaContext = createContext({debugCamera: false, collider: false, currentSceneName: "GAME"});
const HIDDEN_LEVA_SCENES = new Set(["ENTRY", "PLANET_SELECT"]);

export default function LevaProvider({ children }: { children: React.ReactNode; }) {
  const { isDebugCameraActive: isDebugCameraActive, speed: _ , showCulling: showCulling } = useDebugCameraLeva();
  const { isSceneMonitorActive: isSceneMonitorActive } = useSceneMonitorLeva();
  const { isPostprocessingActive: isPostprocessingActive } = usePostprocessingLeva();
  useSceneManagerLeva();

  const { collider } = useControls({ collider: false });
  const hideLeva = HIDDEN_LEVA_SCENES.has(scene);

  return(
    <LevaContext.Provider value={{debugCamera: isDebugCameraActive, collider, currentSceneName: scene}}>
      <Leva hidden={hideLeva} />
      {children}
    </LevaContext.Provider>
  );
}

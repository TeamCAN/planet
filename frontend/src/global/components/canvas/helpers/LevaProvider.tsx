import { useDebugCameraLeva } from "@/global/hooks/leva/useDebugCameraLeva";
import { usePostprocessingLeva } from "@/global/hooks/leva/usePostprocessingLeva";
import { useSceneManagerLeva } from "@/global/hooks/leva/useSceneManagerLeva";
import { useSnowballLeva } from "@/global/hooks/leva/useSnowballLeva";
import { useSceneMonitorLeva } from "@/global/hooks/leva/useSceneMonitorLeva";
import { usePlayerDeathLeva } from "@/global/hooks/leva/usePlayerDeathLeva";
import { useTimeLeva } from "@/global/hooks/leva/useTimeLeva";
import { Leva, useControls } from "leva";
import {LevaContext} from "./LevaContext";
import React from "react";
import { useAudioLeva } from "@/global/hooks/leva/useAudioLeva";
import { useToonRenderingLeva } from "@/global/hooks/leva/useToonRenderingLeva";

// Scenes where the Leva debug panel should stay hidden.
const HIDDEN_LEVA_SCENES = new Set(["ENTRY", "PLANET_SELECT"]);

// Aggregates all Leva debug hooks and exposes their state via LevaContext, also rendering the Leva panel.
export default function LevaProvider({ children }: { children: React.ReactNode; }) {
  const { isDebugCameraActive: isDebugCameraActive, speed: _ , showCulling: showCulling } = useDebugCameraLeva();
  const { isSceneMonitorActive: isSceneMonitorActive } = useSceneMonitorLeva();
  const { isPostprocessingActive: isPostprocessingActive } = usePostprocessingLeva();
  const { currentScene } = useSceneManagerLeva();
  useSnowballLeva();
  usePlayerDeathLeva();
  useTimeLeva();
  useAudioLeva();
  const toon = useToonRenderingLeva();

  const { collider } = useControls({ collider: false });
  // Hide the Leva panel on scenes listed in HIDDEN_LEVA_SCENES.
  const hideLeva = HIDDEN_LEVA_SCENES.has(currentScene);

  return(
    <LevaContext.Provider value={
      {
        debugCamera: isDebugCameraActive,
        collider,
        sceneMonitor: isSceneMonitorActive,
        postprocessing: isPostprocessingActive,
        toon,
        showCulling,
        currentSceneName: currentScene
      }
    }>
      <Leva hidden={hideLeva} />
      {children}
    </LevaContext.Provider>
  );
}


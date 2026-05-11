import { useDebugCameraLeva } from "@/global/hooks/leva/useDebugCameraLeva";
import { useSceneManagerLeva } from "@/global/hooks/leva/useSceneManagerLeva";
import { useSnowballLeva } from "@/global/hooks/leva/useSnowballLeva";
import { useControls } from "leva";
import { createContext } from "react";
import React from "react";

export const LevaContext = createContext({debugCamera: false, collider: false, currentSceneName: "GAME"});

export default function LevaProvider({ children }: { children: React.ReactNode; }) {
  const { isActive: isDebugCameraActive, speed: _ } = useDebugCameraLeva();
  const { currentScene: scene } = useSceneManagerLeva();
  useSnowballLeva();

  const { collider } = useControls({ collider: false });

  return(
    <LevaContext.Provider value={{debugCamera: isDebugCameraActive, collider, currentSceneName: scene}}>
      {children}
    </LevaContext.Provider>
  );
}
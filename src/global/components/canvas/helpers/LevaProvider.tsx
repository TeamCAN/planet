import { useDebugCameraLeva } from "@/global/hooks/leva/useDebugCameraLeva";
import { useControls } from "leva";
import { createContext } from "react";
import React from "react";

export const LevaContext = createContext({debugCamera: false, collider: false});

export default function LevaProvider({ children }: { children: React.ReactNode; }) {
  const { isActive: isDebugCameraActive, speed: _ } = useDebugCameraLeva();

  const { collider } = useControls({ collider: false });

  return(
    <LevaContext.Provider value={{debugCamera: isDebugCameraActive, collider}}>
      {children}
    </LevaContext.Provider>
  );
}
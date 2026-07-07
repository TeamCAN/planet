import { createContext } from "react";

export const LevaContext = createContext({
  debugCamera: false,
  collider: false,
  sceneMonitor: false,
  postprocessing: true,
  showCulling: true,
  currentSceneName: "",
});

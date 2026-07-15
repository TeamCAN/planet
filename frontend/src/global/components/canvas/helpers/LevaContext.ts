import { createContext } from "react";

// Context providing global Leva debug panel state (camera, colliders, monitor, etc.) to consumers.
export const LevaContext = createContext({
  debugCamera: false,
  collider: false,
  sceneMonitor: false,
  postprocessing: true,
  showCulling: true,
  currentSceneName: "",
});

import { createContext } from "react";

// Context providing global Leva debug panel state (camera, colliders, monitor, etc.) to consumers.
export const LevaContext = createContext({
  debugCamera: false,
  collider: false,
  sceneMonitor: false,
  postprocessing: true,
  toon: {
    enabled: false,
    bands: 4,
    softness: 0.3,
    outline: true,
    outlineColor: '#17202b',
    outlineStrength: 1,
    outlineThreshold: 0.05,
    outlineThickness: 1.15,
  },
  showCulling: true,
  currentSceneName: "",
});

import { create } from "zustand";
import { type CameraState } from "@/features/camera/types";

const defaultDebugKeys = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  up: false,
  down: false,
  shift: false,
};

export const useCameraStore = create<CameraState>((set) => ({
  isDebugCamera: false,
  setIsDebugCamera: (isDebug: boolean) => set(() => ({ isDebugCamera: isDebug })),

  debugCameraSpeed: 0,
  setDebugCameraSpeed: (speed: number) => set(()=> ({ debugCameraSpeed: speed })),

  
  mouseDelta: { dx: 0, dy: 0 },
  addMouseDelta: (dx: number, dy: number) =>
    set((state) => ({
      mouseDelta: {
        dx: state.mouseDelta.dx + dx,
        dy: state.mouseDelta.dy + dy,
      },
    })),
  consumeMouseDelta: () => {
    let delta = { dx: 0, dy: 0 };
    set((state) => {
      delta = { ...state.mouseDelta };
      return { mouseDelta: { dx: 0, dy: 0 } };
    });
    return delta;
  },
  absolutePitch: 0,
  setAbsolutePitch: (pitch: number) => set(() => ({ absolutePitch: pitch })),
  rotation: { yaw: 0, pitch: 0 },
  setRotation: (yaw: number, pitch: number) =>
    set(() => ({ rotation: { yaw, pitch } })),
  debugKeys: defaultDebugKeys,
  setDebugKeys: (keys: Partial<typeof defaultDebugKeys>) =>
    set((state) => ({ debugKeys: { ...state.debugKeys, ...keys } })),
}));
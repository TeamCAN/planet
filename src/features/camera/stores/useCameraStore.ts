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
  rotation: { yaw: 0, pitch: 0 },
  setRotation: (yaw: number, pitch: number) =>
    set(() => ({ rotation: { yaw, pitch } })),
  debugKeys: defaultDebugKeys,
  setDebugKeys: (keys: Partial<typeof defaultDebugKeys>) =>
    set((state) => ({ debugKeys: { ...state.debugKeys, ...keys } })),
}));
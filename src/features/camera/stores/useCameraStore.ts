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
  rotationDelta: { yaw: 0, pitch: 0 },
  addRotationDelta: (yaw: number, pitch: number) =>
    set((state) => ({
      rotationDelta: {
        yaw: state.rotationDelta.yaw + yaw,
        pitch: state.rotationDelta.pitch + pitch
      }
    })),
  absolutePitch: 0,
  setAbsolutePitch: (pitch: number) => set(() => ({ absolutePitch: pitch })),
  debugKeys: defaultDebugKeys,
  setDebugKeys: (keys: Partial<typeof defaultDebugKeys>) =>
    set((state) => ({ debugKeys: { ...state.debugKeys, ...keys } })),
}));
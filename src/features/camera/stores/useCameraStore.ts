import { create } from "zustand";
import { type CameraState } from "@/features/camera/types";

export const useCameraStore = create<CameraState>((set) => ({
  rotation: { yaw: 0, pitch: 0 },
  setRotation: (yaw: number, pitch: number) =>
    set(() => ({ rotation: { yaw, pitch } })),
}));
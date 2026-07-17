import { create } from "zustand";
import { type CameraState } from "@/features/camera/types";
import { Vector3 } from "three";
import * as THREE from "three";

// Default (all-false) key state used to initialize the debug camera's movement input.
const defaultDebugKeys = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  up: false,
  down: false,
  shift: false,
};

// Zustand store holding shared camera state: refs to the active cameras, input
// deltas (mouse/keys), rotation, and persisted debug camera position.
export const useCameraStore = create<CameraState>((set) => ({
  debugCameraRef: null,
  setDebugCameraRef: (ref: THREE.PerspectiveCamera | null) => set(() => ({ debugCameraRef: ref })),
  
  basicCameraRef: null,
  setBasicCameraRef: (ref: THREE.PerspectiveCamera | null) => set(() => ({ basicCameraRef: ref })),

  isUnderWater: false,
  setIsUnderWater: (isUnderWater: boolean) => set(() => ({ isUnderWater })),

  isDebugCamera: false,
  setIsDebugCamera: (isDebug: boolean) => set(() => ({ isDebugCamera: isDebug })),

  debugCameraSpeed: 0,
  setDebugCameraSpeed: (speed: number) => set(()=> ({ debugCameraSpeed: speed })),

  debugCameraInitialPosition: new Vector3(0, 0, 0),
  setDebugCameraInitialPosition: (pos) => set(() => ({debugCameraInitialPosition: pos})),

  
  mouseDelta: { dx: 0, dy: 0 },
  addMouseDelta: (dx: number, dy: number) =>
    set((state) => ({
      mouseDelta: {
        dx: state.mouseDelta.dx + dx,
        dy: state.mouseDelta.dy + dy,
      },
    })),
  // Reads the accumulated mouse delta and resets it to zero, so each consumer
  // only processes movement that happened since the last read.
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
import { create } from "zustand";
import { type CameraState } from "@/features/camera/types";
import { Vector3 } from "three";
import * as THREE from "three";

// 카메라 참조와 화면 설정만 저장하며 고빈도 마우스 입력은 별도 버퍼에서 처리한다.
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

  rotation: { yaw: 0, pitch: 0 },
  setRotation: (yaw: number, pitch: number) =>
    set(() => ({ rotation: { yaw, pitch } })),
}));

import * as THREE from 'three'

// Shape of the shared camera Zustand store: camera refs, input state, and
// persisted position/rotation data used by both the basic and debug cameras.
export interface CameraState {
  debugCameraRef: THREE.PerspectiveCamera | null;
  setDebugCameraRef: (ref: THREE.PerspectiveCamera | null) => void;
  basicCameraRef: THREE.PerspectiveCamera | null;
  setBasicCameraRef: (ref: THREE.PerspectiveCamera | null) => void;
  isUnderWater: boolean;
  setIsUnderWater: (isUnderWater: boolean) => void;
  isDebugCamera: boolean;
  setIsDebugCamera: (isDebug: boolean) => void;
  debugCameraSpeed: number;
  setDebugCameraSpeed: (speed: number) => void;
  debugCameraInitialPosition: THREE.Vector3;
  setDebugCameraInitialPosition: (pos: THREE.Vector3) => void;
  mouseDelta: { dx: number; dy: number };
  addMouseDelta: (dx: number, dy: number) => void;
  consumeMouseDelta: () => { dx: number; dy: number };
  absolutePitch: number;
  setAbsolutePitch: (pitch: number) => void;
  rotation: { yaw: number; pitch: number };
  setRotation: (yaw: number, pitch: number) => void;
  debugKeys: {
    forward: boolean;
    backward: boolean;
    left: boolean;
    right: boolean;
    up: boolean;
    down: boolean;
    shift: boolean;
  };
  setDebugKeys: (keys: Partial<CameraState['debugKeys']>) => void;
}
export interface CameraState {
  isDebugCamera: boolean;
  setIsDebugCamera: (isDebug: boolean) => void;
  rotationDelta: { yaw: number; pitch: number };
  addRotationDelta: (yaw: number, pitch: number) => void;
  absolutePitch: number;
  setAbsolutePitch: (pitch: number) => void;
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
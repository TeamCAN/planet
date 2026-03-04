export interface CameraState {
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
export interface CameraState {
  rotation: { yaw: number; pitch: number };
  setRotation: (yaw: number, pitch: number) => void;
}
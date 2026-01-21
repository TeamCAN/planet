export interface CameraProps {
  initialPosition?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
}

export interface CameraState {
  rotation: { yaw: number; pitch: number };
  setRotation: (yaw: number, pitch: number) => void;
}
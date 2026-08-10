import type { PerspectiveCamera } from 'three';

let debugCamera: PerspectiveCamera | null = null;

export function setDebugCameraForPrewarm(camera: PerspectiveCamera | null): void {
  debugCamera = camera;
}

export function getDebugCameraForPrewarm(): PerspectiveCamera | null {
  return debugCamera;
}

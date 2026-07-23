const consumedMouseDelta = { dx: 0, dy: 0 };

export interface DebugCameraKeys {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  shift: boolean;
}

const debugCameraKeys: DebugCameraKeys = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  up: false,
  down: false,
  shift: false,
};

let accumulatedDx = 0;
let accumulatedDy = 0;
let absolutePitch = 0;

export function addCameraMouseDelta(dx: number, dy: number) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  accumulatedDx += dx;
  accumulatedDy += dy;
}

export function consumeCameraMouseDelta() {
  consumedMouseDelta.dx = accumulatedDx;
  consumedMouseDelta.dy = accumulatedDy;
  accumulatedDx = 0;
  accumulatedDy = 0;
  return consumedMouseDelta;
}

export function clearCameraMouseDelta() {
  accumulatedDx = 0;
  accumulatedDy = 0;
}

export function setDebugCameraKeys(keys: Partial<DebugCameraKeys>) {
  Object.assign(debugCameraKeys, keys);
}

export function getDebugCameraKeys(): Readonly<DebugCameraKeys> {
  return debugCameraKeys;
}

export function clearDebugCameraKeys() {
  for (const key of Object.keys(debugCameraKeys) as (keyof DebugCameraKeys)[]) {
    debugCameraKeys[key] = false;
  }
}

export function getCameraAbsolutePitch() {
  return absolutePitch;
}

export function setCameraAbsolutePitch(pitch: number) {
  absolutePitch = pitch;
}

export function resetCameraInput() {
  clearCameraMouseDelta();
  clearDebugCameraKeys();
  absolutePitch = 0;
}

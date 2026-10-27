import { markPoseInput } from '@/global/utils/poseTelemetry';
const consumedMouseDelta = { dx: 0, dy: 0 };
const consumedRecoil = { pitch: 0, yaw: 0 };
const consumedShake = { x: 0, y: 0 };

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
let recoilPitchVelocity = 0;
let recoilYawVelocity = 0;
let recoilRecovery = 16;
let recoilHorizontalDirection = 1;
let recoilHorizontalShotsRemaining = 0;
let aimBlend = 0;
let shakeIntensity = 0;
let shakeUntil = 0;
let fovPunchOffset = 0;
let fovPunchRecovery = 18;

export function addCameraMouseDelta(dx: number, dy: number) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  if (dx !== 0 || dy !== 0) markPoseInput('look');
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

export function addCameraRecoil(pitch: number, yaw: number, recovery: number) {
  if (!Number.isFinite(pitch) || !Number.isFinite(yaw) || !Number.isFinite(recovery)) return;

  if (recoilHorizontalShotsRemaining <= 0) {
    recoilHorizontalDirection = Math.random() < 0.5 ? -1 : 1;
    recoilHorizontalShotsRemaining = 1 + Math.floor(Math.random() * 3);
  }

  recoilPitchVelocity += pitch * (0.9 + Math.random() * 0.22);
  recoilYawVelocity += recoilHorizontalDirection * yaw * (0.65 + Math.random() * 0.7);
  recoilRecovery = Math.max(0.001, recovery);
  recoilHorizontalShotsRemaining -= 1;
}

export function consumeCameraRecoil(delta: number) {
  consumedRecoil.pitch = recoilPitchVelocity;
  consumedRecoil.yaw = recoilYawVelocity;

  const damping = Math.exp(-Math.max(0, delta) * recoilRecovery);
  recoilPitchVelocity *= damping;
  recoilYawVelocity *= damping;

  if (Math.abs(recoilPitchVelocity) < 0.00001) recoilPitchVelocity = 0;
  if (Math.abs(recoilYawVelocity) < 0.00001) recoilYawVelocity = 0;

  return consumedRecoil;
}

export function addCameraShake(intensity: number, durationMs: number) {
  if (!Number.isFinite(intensity) || !Number.isFinite(durationMs)) return;
  shakeIntensity = Math.max(shakeIntensity, Math.max(0, intensity));
  shakeUntil = Math.max(shakeUntil, performance.now() + Math.max(0, durationMs));
}

export function consumeCameraShake() {
  const remainingMs = shakeUntil - performance.now();
  if (remainingMs <= 0 || shakeIntensity <= 0) {
    shakeIntensity = 0;
    consumedShake.x = 0;
    consumedShake.y = 0;
    return consumedShake;
  }

  const fade = Math.min(1, remainingMs / 80);
  consumedShake.x = (Math.random() * 2 - 1) * shakeIntensity * fade;
  consumedShake.y = (Math.random() * 2 - 1) * shakeIntensity * fade;
  return consumedShake;
}

export function addFovPunch(amount: number, recovery: number) {
  if (!Number.isFinite(amount) || !Number.isFinite(recovery)) return;
  fovPunchOffset = Math.max(fovPunchOffset, Math.max(0, amount));
  fovPunchRecovery = Math.max(0.001, recovery);
}

export function consumeFovPunch(delta: number) {
  const current = fovPunchOffset;
  const damping = Math.exp(-Math.max(0, delta) * fovPunchRecovery);
  fovPunchOffset *= damping;
  if (Math.abs(fovPunchOffset) < 0.001) fovPunchOffset = 0;
  return current;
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

export function getAimBlend() {
  return aimBlend;
}

export function resetAimBlend() {
  aimBlend = 0;
}

export function updateAimBlend(isAiming: boolean, delta: number, lerpFactor: number) {
  const target = isAiming ? 1 : 0;
  aimBlend += (target - aimBlend) * (1 - Math.exp(-Math.max(0, delta) * lerpFactor));
  return aimBlend;
}

export function resetCameraInput() {
  clearCameraMouseDelta();
  clearDebugCameraKeys();
  absolutePitch = 0;
  resetAimBlend();
  recoilPitchVelocity = 0;
  recoilYawVelocity = 0;
  recoilRecovery = 16;
  recoilHorizontalDirection = 1;
  recoilHorizontalShotsRemaining = 0;
  shakeIntensity = 0;
  shakeUntil = 0;
  fovPunchOffset = 0;
  fovPunchRecovery = 18;
}

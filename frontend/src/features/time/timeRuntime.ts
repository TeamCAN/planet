import * as THREE from "three";
import type { TimeLightState } from "./types";

const lightState: TimeLightState = {
  position: new THREE.Vector3(0, 5000, 0),
  target: new THREE.Vector3(0, 500, 0),
  direction: new THREE.Vector3(0, -1, 0),
  sunPosition: new THREE.Vector3(0, 5000, 0),
  moonPosition: new THREE.Vector3(3500, 3500, 0),
  sunVisibility: 1,
  moonVisibility: 0,
  starVisibility: 0,
  moonElevation: -1,
  color: new THREE.Color("#f7fbff"),
  intensity: 1.5,
};

let timeScale = 1;
let realTimeAnchorMs = Date.now();
let sharedTimeAnchorMs = realTimeAnchorMs;
let visualTimeSnapRevision = 0;

function calculateSharedTimeMilliseconds(realTimeMs: number) {
  return sharedTimeAnchorMs + (realTimeMs - realTimeAnchorMs) * timeScale;
}

export function getTimeLightState() {
  return lightState;
}

export function getSharedTimeMilliseconds() {
  return calculateSharedTimeMilliseconds(Date.now());
}

export function getSharedTimeSeconds() {
  return getSharedTimeMilliseconds() / 1000;
}

export function synchronizeSharedTime(sharedTimeMs: number, receivedAtMs = Date.now()) {
  if (!Number.isFinite(sharedTimeMs)) return;
  sharedTimeAnchorMs = sharedTimeMs;
  realTimeAnchorMs = receivedAtMs;
}

export function getTimeScale() {
  return timeScale;
}

export function getVisualTimeSnapRevision() {
  return visualTimeSnapRevision;
}

export function requestVisualTimeSnap() {
  visualTimeSnapRevision += 1;
}

export function setTimeScale(nextTimeScale: number, changedAtMs = Date.now()) {
  if (!Number.isFinite(nextTimeScale) || nextTimeScale < 0) return;
  sharedTimeAnchorMs = calculateSharedTimeMilliseconds(changedAtMs);
  realTimeAnchorMs = changedAtMs;
  timeScale = nextTimeScale;
}

export function setOrbitProgress(progress: number, dayDuration: number) {
  if (!Number.isFinite(progress) || dayDuration <= 0) return;
  const sharedSeconds = getSharedTimeSeconds();
  const cycleStart = Math.floor(sharedSeconds / dayDuration) * dayDuration;
  const normalizedProgress = ((progress % 1) + 1) % 1;
  synchronizeSharedTime((cycleStart + normalizedProgress * dayDuration) * 1000);
}

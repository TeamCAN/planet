import * as THREE from "three";
import type { TimeOfDay, TimeSystemConfig } from "./types";

const _orbitAxis = new THREE.Vector3();
const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _reference = new THREE.Vector3();

export function getOrbitProgress(elapsedSeconds: number, dayDuration: number) {
  const progress = (elapsedSeconds / dayDuration) % 1;
  return progress < 0 ? progress + 1 : progress;
}

export function calculateOrbitPoint(
  progress: number,
  config: Pick<TimeSystemConfig, "orbitRadius" | "orbitAxis" | "initialAngle">,
  target: THREE.Vector3,
) {
  _orbitAxis.fromArray(config.orbitAxis).normalize();
  _reference.set(0, 1, 0);
  if (Math.abs(_orbitAxis.dot(_reference)) > 0.99) _reference.set(1, 0, 0);

  _basisX.crossVectors(_orbitAxis, _reference).normalize();
  _basisY.crossVectors(_orbitAxis, _basisX).normalize();

  const angle = config.initialAngle + progress * Math.PI * 2;
  return target
    .copy(_basisX)
    .multiplyScalar(Math.cos(angle) * config.orbitRadius)
    .addScaledVector(_basisY, Math.sin(angle) * config.orbitRadius);
}

export function classifyTimeOfDay(
  solarElevation: number,
  isRising: boolean,
  config: Pick<TimeSystemConfig, "dawnStartAngle" | "dayStartAngle">,
): TimeOfDay {
  const dawnStart = Math.sin(THREE.MathUtils.degToRad(config.dawnStartAngle));
  const dayStart = Math.sin(THREE.MathUtils.degToRad(config.dayStartAngle));

  if (solarElevation >= dayStart) return "day";
  if (solarElevation <= dawnStart) return "night";
  return isRising ? "dawn" : "dusk";
}

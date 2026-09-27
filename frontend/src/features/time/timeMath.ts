import * as THREE from "three";
import type { TimeOfDay, TimeSystemConfig } from "./types";

const _orbitAxis = new THREE.Vector3();
const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _reference = new THREE.Vector3();
const _sunHorizonDirection = new THREE.Vector3();
const _moonHorizonDirection = new THREE.Vector3();
const _horizonCross = new THREE.Vector3();
const MIN_SHADOW_ELEVATION = 0.08;

export function blendKeyLightDirection(
  sunDirection: THREE.Vector3,
  moonDirection: THREE.Vector3,
  surfaceNormal: THREE.Vector3,
  moonWeight: number,
  target: THREE.Vector3,
  angleState: { current: number | null },
) {
  const sunElevation = sunDirection.dot(surfaceNormal);
  const moonElevation = moonDirection.dot(surfaceNormal);
  _sunHorizonDirection.copy(sunDirection).addScaledVector(surfaceNormal, -sunElevation);
  _moonHorizonDirection.copy(moonDirection).addScaledVector(surfaceNormal, -moonElevation);
  if (_sunHorizonDirection.lengthSq() < 0.000001) _sunHorizonDirection.copy(_moonHorizonDirection);
  if (_moonHorizonDirection.lengthSq() < 0.000001) _moonHorizonDirection.copy(_sunHorizonDirection);
  if (_sunHorizonDirection.lengthSq() < 0.000001) {
    _reference.set(Math.abs(surfaceNormal.y) < 0.9 ? 0 : 1, Math.abs(surfaceNormal.y) < 0.9 ? 1 : 0, 0);
    _sunHorizonDirection.crossVectors(surfaceNormal, _reference);
    _moonHorizonDirection.copy(_sunHorizonDirection);
  }
  _sunHorizonDirection.normalize();
  _moonHorizonDirection.normalize();

  // 반대편 광원으로 수평 회전해 정오 수준의 순간 밝기 상승 방지
  const wrappedAngle = Math.atan2(
    surfaceNormal.dot(_horizonCross.crossVectors(_sunHorizonDirection, _moonHorizonDirection)),
    _sunHorizonDirection.dot(_moonHorizonDirection),
  );
  // 반대편 광원의 회전각이 ±π 경계를 넘을 때 이전 방향으로 이어서 회전
  const angle = angleState.current === null
    ? wrappedAngle
    : wrappedAngle + Math.PI * 2 * Math.round((angleState.current - wrappedAngle) / (Math.PI * 2));
  angleState.current = angle;
  const elevation = THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(sunElevation, moonElevation, moonWeight),
    MIN_SHADOW_ELEVATION,
    1,
  );
  return target.copy(_sunHorizonDirection)
    .applyAxisAngle(surfaceNormal, angle * moonWeight)
    .multiplyScalar(Math.sqrt(1 - elevation * elevation))
    .addScaledVector(surfaceNormal, elevation)
    .normalize();
}

export function getOrbitProgress(elapsedSeconds: number, dayDuration: number) {
  const progress = (elapsedSeconds / dayDuration) % 1;
  return progress < 0 ? progress + 1 : progress;
}

export function isSolarElevationRising(
  sunPosition: THREE.Vector3,
  surfaceNormal: THREE.Vector3,
  orbitAxis: readonly [number, number, number],
  previousRising: boolean,
) {
  _orbitAxis.fromArray(orbitAxis).normalize();
  const elevationVelocity = _reference.crossVectors(_orbitAxis, sunPosition).dot(surfaceNormal);
  return Math.abs(elevationVelocity) < 0.000001 ? previousRising : elevationVelocity > 0;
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

export function getSolarColorWeights(solarElevation: number) {
  const daylight = THREE.MathUtils.smoothstep(solarElevation, -0.14, 0.24);
  const twilight = THREE.MathUtils.smoothstep(solarElevation, -0.16, -0.03)
    * (1 - THREE.MathUtils.smoothstep(solarElevation, 0.06, 0.22));
  return { daylight, twilight };
}

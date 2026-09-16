import { button, folder, useControls } from "leva";
import * as THREE from "three";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { DEFAULT_TIME_CONFIG } from "@/features/time/constants";
import {
  requestVisualTimeSnap,
  setOrbitProgress,
  setTimeScale,
  useTimeStore,
} from "@/features/time";
import type { TimeOfDay, TimeSystemConfig } from "@/features/time";
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';

const TIME_DEBUG_SCENES = new Set([
  "GAME",
  "PLANET",
  "SNOW",
  "SNOW_PEER_SYNC",
  "INTEGRATED",
]);
const _cameraPosition = new THREE.Vector3();
const _playerPosition = new THREE.Vector3();
const _observerNormal = new THREE.Vector3();
const _orbitAxis = new THREE.Vector3();
const _reference = new THREE.Vector3();
const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();

function findOrbitProgressForTimeOfDay(
  observerPosition: THREE.Vector3,
  phase: TimeOfDay,
  config: TimeSystemConfig,
) {
  const observerRadius = observerPosition.length();
  _observerNormal.copy(observerPosition);
  if (observerRadius < 0.000001) {
    _observerNormal.set(0, 1, 0);
  } else {
    _observerNormal.divideScalar(observerRadius);
  }

  _orbitAxis.fromArray(config.orbitAxis).normalize();
  _reference.set(0, 1, 0);
  if (Math.abs(_orbitAxis.dot(_reference)) > 0.99) _reference.set(1, 0, 0);
  _basisX.crossVectors(_orbitAxis, _reference).normalize();
  _basisY.crossVectors(_orbitAxis, _basisX).normalize();

  const projectedX = _observerNormal.dot(_basisX);
  const projectedY = _observerNormal.dot(_basisY);
  const projectionLength = Math.hypot(projectedX, projectedY);
  if (projectionLength < 0.000001) return 0;

  const peakAngle = Math.atan2(projectedY, projectedX);
  let targetAngle = peakAngle;

  if (phase === "night") {
    targetAngle += Math.PI;
  } else if (phase === "dawn" || phase === "dusk") {
    const twilightElevation = (
      Math.sin(THREE.MathUtils.degToRad(config.dawnStartAngle))
      + Math.sin(THREE.MathUtils.degToRad(config.dayStartAngle))
    ) / 2;
    const oneMinusElevationSq = 1 - twilightElevation * twilightElevation;
    const root = Math.sqrt(Math.max(
      0,
      config.orbitRadius * config.orbitRadius
        - observerRadius * observerRadius * oneMinusElevationSq,
    ));
    const projectedSunDistance = observerRadius * oneMinusElevationSq
      + twilightElevation * root;
    const projectedOrbitRadius = config.orbitRadius * projectionLength;
    const twilightOffset = Math.acos(THREE.MathUtils.clamp(
      projectedSunDistance / projectedOrbitRadius,
      -1,
      1,
    ));
    targetAngle += phase === "dawn" ? -twilightOffset : twilightOffset;
  }

  const progress = (targetAngle - config.initialAngle) / (Math.PI * 2);
  return ((progress % 1) + 1) % 1;
}

function moveToTimeOfDay(phase: TimeOfDay) {
  _playerPosition.fromArray(usePlayerStatsStore.getState().position);
  let observerPosition = _playerPosition;
  if (_playerPosition.lengthSq() < 0.000001) {
    const cameraState = useCameraStore.getState();
    const camera = cameraState.isDebugCamera
      ? cameraState.debugCameraRef
      : cameraState.basicCameraRef;
    if (!camera) return;
    camera.updateMatrixWorld(true);
    camera.getWorldPosition(_cameraPosition);
    observerPosition = _cameraPosition;
  }
  const progress = findOrbitProgressForTimeOfDay(
    observerPosition,
    phase,
    DEFAULT_TIME_CONFIG,
  );
  setOrbitProgress(progress, DEFAULT_TIME_CONFIG.dayDuration);
  requestVisualTimeSnap();
  const previousIsRising = useTimeStore.getState().isRising;
  const isRising = phase === "dawn"
    ? true
    : phase === "dusk"
      ? false
      : previousIsRising;
  useTimeStore.setState({ orbitProgress: progress, isRising });
}

export function useTimeLeva() {
  useControls(() => ({
    Time: folder({
      factor: {
        value: 1,
        min: 0,
        max: 10,
        step: 0.1,
        label: "Speed",
        onChange: (value: number) => setTimeScale(value),
      },
      Day: button(() => moveToTimeOfDay("day"), { disabled: false }),
      Dawn: button(() => moveToTimeOfDay("dawn"), { disabled: false }),
      Dusk: button(() => moveToTimeOfDay("dusk"), { disabled: false }),
      Night: button(() => moveToTimeOfDay("night"), { disabled: false }),
    }, {
      render: (get) => TIME_DEBUG_SCENES.has(get("Runtime.scene")),
      collapsed: true,
    }),
  }));
}

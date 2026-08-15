import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DEFAULT_TIME_CONFIG, TIME_LIGHT_COLORS } from "./constants";
import { calculateOrbitPoint, classifyTimeOfDay, getOrbitProgress } from "./timeMath";
import { getSharedTimeSeconds, getTimeLightState } from "./timeRuntime";
import { useTimeStore } from "./stores/useTimeStore";
import type { TimeSystemConfig } from "./types";
import { updatePlanetBounceLighting } from '@/features/graphic/planetBounceTexture';

interface TimeSystemProps {
  config?: Partial<TimeSystemConfig>;
  paused?: boolean;
}

const _playerNormal = new THREE.Vector3();
const _toSun = new THREE.Vector3();
const _skyColor = new THREE.Color();
const _groundColor = new THREE.Color();
const _backgroundColor = new THREE.Color();
const _nightLight = new THREE.Color(TIME_LIGHT_COLORS.night);
const _horizonLight = new THREE.Color(TIME_LIGHT_COLORS.horizon);
const _dayLight = new THREE.Color(TIME_LIGHT_COLORS.day);
const _ambientNight = new THREE.Color(TIME_LIGHT_COLORS.ambientNight);
const _skyNight = new THREE.Color(TIME_LIGHT_COLORS.skyNight);
const _skyDawn = new THREE.Color(TIME_LIGHT_COLORS.skyDawn);
const _skyDay = new THREE.Color(TIME_LIGHT_COLORS.skyDay);
const _groundNight = new THREE.Color(TIME_LIGHT_COLORS.groundNight);
const _groundDay = new THREE.Color(TIME_LIGHT_COLORS.groundDay);
const _backgroundNight = new THREE.Color(TIME_LIGHT_COLORS.backgroundNight);
const _backgroundDawn = new THREE.Color(TIME_LIGHT_COLORS.backgroundDawn);
const _backgroundDay = new THREE.Color(TIME_LIGHT_COLORS.backgroundDay);

export function TimeSystem({ config: configOverrides, paused = false }: TimeSystemProps) {
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemisphereRef = useRef<THREE.HemisphereLight>(null);
  const pausedTimeRef = useRef<number | null>(null);
  const previousElevationRef = useRef<number | null>(null);
  const storeUpdateRef = useRef(0);
  const config = useMemo(
    () => ({ ...DEFAULT_TIME_CONFIG, ...configOverrides }),
    [configOverrides],
  );

  useFrame((state, delta) => {
    const sharedTime = getSharedTimeSeconds();
    if (paused && pausedTimeRef.current === null) pausedTimeRef.current = sharedTime;
    if (!paused) pausedTimeRef.current = null;

    const time = pausedTimeRef.current ?? sharedTime;
    const progress = getOrbitProgress(time, config.dayDuration);
    const light = getTimeLightState();
    calculateOrbitPoint(progress, config, light.position);

    state.camera.getWorldPosition(light.target);

    _playerNormal.copy(light.target).normalize();
    _toSun.copy(light.position).sub(light.target).normalize();
    light.direction.copy(_toSun).negate();

    const elevation = _playerNormal.dot(_toSun);
    const previousElevation = previousElevationRef.current;
    const elevationDelta = previousElevation === null ? 0 : elevation - previousElevation;
    const isRising = Math.abs(elevationDelta) < 0.000001
      ? useTimeStore.getState().isRising
      : elevationDelta > 0;
    previousElevationRef.current = elevation;

    const daylight = THREE.MathUtils.smoothstep(elevation, -0.12, 0.35);
    const horizon = 1 - THREE.MathUtils.smoothstep(Math.abs(elevation), 0.04, 0.42);
    light.color.copy(_nightLight).lerp(_dayLight, daylight).lerp(_horizonLight, horizon * 0.72);
    light.intensity = THREE.MathUtils.lerp(0.18, 2.1, daylight);

    const skyDaylight = THREE.MathUtils.smoothstep(elevation, -0.2, 0.3);
    if (ambientRef.current) {
      ambientRef.current.intensity = THREE.MathUtils.lerp(0.42, 0, skyDaylight);
    }
    _skyColor.copy(_skyNight).lerp(_skyDay, skyDaylight).lerp(_skyDawn, horizon * 0.55);
    _groundColor.copy(_groundNight).lerp(_groundDay, skyDaylight);
    const skyIntensity = THREE.MathUtils.lerp(0.32, 1, skyDaylight);
    if (hemisphereRef.current) {
      hemisphereRef.current.color.copy(_skyColor);
      hemisphereRef.current.groundColor.copy(_groundColor);
      hemisphereRef.current.intensity = skyIntensity;
    }
    updatePlanetBounceLighting(
      _toSun,
      light.color,
      light.intensity,
      _skyColor,
      skyIntensity,
    );
    state.scene.environmentIntensity = THREE.MathUtils.lerp(0.28, 1.15, skyDaylight);
    if (state.scene.background instanceof THREE.Color) {
      _backgroundColor
        .copy(_backgroundNight)
        .lerp(_backgroundDay, skyDaylight)
        .lerp(_backgroundDawn, horizon * 0.45);
      state.scene.background.copy(_backgroundColor);
    }

    storeUpdateRef.current += delta;
    if (storeUpdateRef.current >= 0.2) {
      storeUpdateRef.current = 0;
      useTimeStore.getState().setTime({
        phase: classifyTimeOfDay(elevation, isRising, config),
        solarElevation: elevation,
        orbitProgress: progress,
        isRising,
      });
    }

  });

  return (
    <>
      <ambientLight ref={ambientRef} color={_ambientNight} intensity={0.42} />
      <hemisphereLight ref={hemisphereRef} />
    </>
  );
}

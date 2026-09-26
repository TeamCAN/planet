import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { DEFAULT_TIME_CONFIG, TIME_FOG_COLORS, TIME_LIGHT_COLORS } from "./constants";
import { blendKeyLightDirection, calculateOrbitPoint, classifyTimeOfDay, getOrbitProgress, getSolarColorWeights } from "./timeMath";
import {
  getSharedTimeSeconds,
  getTimeLightState,
  getTimeScale,
  getVisualTimeSnapRevision,
} from "./timeRuntime";
import { useTimeStore } from "./stores/useTimeStore";
import type { TimeSystemConfig } from "./types";
import { updatePlanetBounceLighting } from '@/features/graphic/planetBounceTexture';
import { updateTimeColorGrading } from '@/features/graphic/postprocessing/TimeColorGradingEffect';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { emberPalette } from '@/features/graphic/visualPalette';

interface TimeSystemProps {
  config?: Partial<TimeSystemConfig>;
  paused?: boolean;
  sharedLights?: boolean;
}

const _playerNormal = new THREE.Vector3();
const _observerPosition = new THREE.Vector3();
const _toSun = new THREE.Vector3();
const _toMoon = new THREE.Vector3();
const _keyLightDirection = new THREE.Vector3();
const _skyColor = new THREE.Color();
const _groundColor = new THREE.Color();
const _backgroundColor = new THREE.Color();
const _fogColor = new THREE.Color();
const _nightLight = new THREE.Color(TIME_LIGHT_COLORS.night);
const _horizonLight = new THREE.Color(TIME_LIGHT_COLORS.horizon);
const _dayLight = new THREE.Color(TIME_LIGHT_COLORS.day);
const _moonLight = new THREE.Color(TIME_LIGHT_COLORS.moon);
const _sunLight = new THREE.Color();
const _ambientNight = new THREE.Color(TIME_LIGHT_COLORS.ambientNight);
const _skyNight = new THREE.Color(TIME_LIGHT_COLORS.skyNight);
const _skyDawn = new THREE.Color(TIME_LIGHT_COLORS.skyDawn);
const _skyDusk = new THREE.Color(TIME_LIGHT_COLORS.skyDusk);
const _skyDay = new THREE.Color(TIME_LIGHT_COLORS.skyDay);
const _groundNight = new THREE.Color(TIME_LIGHT_COLORS.groundNight);
const _groundHorizon = new THREE.Color(TIME_LIGHT_COLORS.groundHorizon);
const _groundDay = new THREE.Color(TIME_LIGHT_COLORS.groundDay);
const _backgroundNight = new THREE.Color(TIME_LIGHT_COLORS.backgroundNight);
const _backgroundDawn = new THREE.Color(TIME_LIGHT_COLORS.backgroundDawn);
const _backgroundDusk = new THREE.Color(TIME_LIGHT_COLORS.backgroundDusk);
const _backgroundDay = new THREE.Color(TIME_LIGHT_COLORS.backgroundDay);
const _fogNight = new THREE.Color(TIME_FOG_COLORS.night);
const _fogDawn = new THREE.Color(TIME_FOG_COLORS.dawn);
const _fogDay = new THREE.Color(TIME_FOG_COLORS.day);
const _fogDusk = new THREE.Color(TIME_FOG_COLORS.dusk);
const _emberSkyNight = new THREE.Color(emberPalette.skyNight);
const _emberSkyDay = new THREE.Color(emberPalette.skyDay);
const _emberSkyDawn = new THREE.Color(emberPalette.skyDawn);
const _emberSkyDusk = new THREE.Color(emberPalette.skyDusk);
const _emberGroundNight = new THREE.Color(emberPalette.groundNight);
const _emberGroundDay = new THREE.Color(emberPalette.groundDay);
const _emberBackgroundNight = new THREE.Color(emberPalette.backgroundNight);
const _emberBackgroundDay = new THREE.Color(emberPalette.backgroundDay);
const _emberBackgroundDawn = new THREE.Color(emberPalette.backgroundDawn);
const _emberBackgroundDusk = new THREE.Color(emberPalette.backgroundDusk);
const _emberFogNight = new THREE.Color(emberPalette.fogNight);
const _emberFogDay = new THREE.Color(emberPalette.fogDay);
const _emberFogDawn = new THREE.Color(emberPalette.fogDawn);
const _emberFogDusk = new THREE.Color(emberPalette.fogDusk);
const VISUAL_ELEVATION_SPEED = 0.12;

export function TimeSystem({ config: configOverrides, paused = false, sharedLights = false }: TimeSystemProps) {
  const scene = useThree((state) => state.scene);
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemisphereRef = useRef<THREE.HemisphereLight>(null);
  useLayoutEffect(() => {
    if (!sharedLights) return;
    // 로비에서 컴파일된 조명 객체를 유지하고 게임 시간에 맞춰 값만 갱신
    ambientRef.current = scene.getObjectByName('shared-time-ambient') as THREE.AmbientLight;
    hemisphereRef.current = scene.getObjectByName('shared-time-hemisphere') as THREE.HemisphereLight;
  }, [scene, sharedLights]);
  const pausedTimeRef = useRef<number | null>(null);
  const previousElevationRef = useRef<number | null>(null);
  const visualElevationRef = useRef<number | null>(null);
  const visualTimeSnapRevisionRef = useRef(getVisualTimeSnapRevision());
  const storeUpdateRef = useRef(0);
  const config = useMemo(
    () => ({ ...DEFAULT_TIME_CONFIG, ...configOverrides }),
    [configOverrides],
  );
  const moonOrbitConfig = useMemo(() => ({
    orbitRadius: config.orbitRadius,
    orbitAxis: config.moonOrbitAxis,
    initialAngle: config.moonInitialAngle,
  }), [config]);

  useFrame((state, delta) => {
    const sharedTime = getSharedTimeSeconds();
    if (paused && pausedTimeRef.current === null) pausedTimeRef.current = sharedTime;
    if (!paused) pausedTimeRef.current = null;

    const time = pausedTimeRef.current ?? sharedTime;
    const progress = getOrbitProgress(time, config.dayDuration);
    const light = getTimeLightState();
    calculateOrbitPoint(progress, config, light.sunPosition);
    calculateOrbitPoint(progress, moonOrbitConfig, light.moonPosition);

    _observerPosition.fromArray(usePlayerStatsStore.getState().position);
    if (_observerPosition.lengthSq() < 0.000001) {
      state.camera.getWorldPosition(_observerPosition);
    }
    light.target.copy(_observerPosition);

    _playerNormal.copy(light.target).normalize();
    _toSun.copy(light.sunPosition).sub(light.target).normalize();

    const elevation = _playerNormal.dot(_toSun);
    const previousElevation = previousElevationRef.current;
    const elevationDelta = previousElevation === null ? 0 : elevation - previousElevation;
    const isTimeJump = Math.abs(elevationDelta) > 0.1;
    const isRising = Math.abs(elevationDelta) < 0.000001 || isTimeJump
      ? useTimeStore.getState().isRising
      : elevationDelta > 0;
    previousElevationRef.current = elevation;
    const visualTimeSnapRevision = getVisualTimeSnapRevision();
    const shouldSnapVisualTime =
      visualTimeSnapRevision !== visualTimeSnapRevisionRef.current;
    visualTimeSnapRevisionRef.current = visualTimeSnapRevision;

    const previousVisualElevation = visualElevationRef.current ?? elevation;
    const maxVisualStep = VISUAL_ELEVATION_SPEED * Math.max(1, getTimeScale()) * delta;
    const visualElevation = shouldSnapVisualTime
      ? elevation
      : previousVisualElevation + THREE.MathUtils.clamp(
        elevation - previousVisualElevation,
        -maxVisualStep,
        maxVisualStep,
      );
    visualElevationRef.current = visualElevation;
    const { daylight, twilight: horizon } = getSolarColorWeights(visualElevation);
    _toMoon.copy(light.moonPosition).sub(light.target).normalize();
    const moonElevation = _playerNormal.dot(_toMoon);
    const darkness = 1 - THREE.MathUtils.smoothstep(visualElevation, -0.42, -0.08);
    const moonAboveHorizon = THREE.MathUtils.smoothstep(moonElevation, -0.1, 0.08);
    const moonlight = darkness * moonAboveHorizon;
    const autumn = useSceneStore.getState().currentScene === 'EMBER_PLANET';
    updateTimeColorGrading(daylight, horizon, isRising, autumn);

    _sunLight.copy(_nightLight).lerp(_dayLight, daylight).lerp(_horizonLight, horizon * 0.86);
    const sunlightIntensity = daylight * 2.2 + horizon * 0.9;
    const moonlightIntensity = moonlight * 1.55;

    light.sunVisibility = THREE.MathUtils.smoothstep(visualElevation, -0.14, 0.04);
    light.moonVisibility = moonAboveHorizon * THREE.MathUtils.lerp(0.34, 1, darkness);
    light.starVisibility = darkness;
    light.moonElevation = moonElevation;
    const keyLightIntensity = sunlightIntensity + moonlightIntensity;
    const moonWeight = keyLightIntensity > 0.000001
      ? moonlightIntensity / keyLightIntensity
      : 0;
    // 그림자 방향은 광량 비율보다 넓은 시간대에 걸쳐 전환
    const shadowMoonWeight =
      (1 - THREE.MathUtils.smoothstep(visualElevation, -0.55, 0.25)) * moonAboveHorizon;
    blendKeyLightDirection(_toSun, _toMoon, _playerNormal, shadowMoonWeight, _keyLightDirection);
    light.position.copy(_observerPosition)
      .addScaledVector(_keyLightDirection, config.orbitRadius);
    light.direction.copy(_keyLightDirection).negate();
    light.color.copy(_sunLight).lerp(_moonLight, moonWeight);
    light.intensity = keyLightIntensity;

    if (ambientRef.current) {
      ambientRef.current.color.copy(_ambientNight).lerp(_horizonLight, horizon * 0.85);
      ambientRef.current.intensity = THREE.MathUtils.lerp(0.4, 0, daylight)
        + horizon * 0.45;
    }
    _skyColor.copy(autumn ? _emberSkyNight : _skyNight)
      .lerp(autumn ? _emberSkyDay : _skyDay, daylight)
      .lerp(isRising ? autumn ? _emberSkyDawn : _skyDawn : autumn ? _emberSkyDusk : _skyDusk, horizon * 0.84);
    _groundColor.copy(autumn ? _emberGroundNight : _groundNight)
      .lerp(autumn ? _emberGroundDay : _groundDay, daylight)
      .lerp(_groundHorizon, horizon * (autumn ? 0.28 : 0.75));
    const skyIntensity = THREE.MathUtils.lerp(0.54, 1, daylight) + horizon * 0.45;
    if (hemisphereRef.current) {
      hemisphereRef.current.color.copy(_skyColor);
      hemisphereRef.current.groundColor.copy(_groundColor);
      hemisphereRef.current.intensity = skyIntensity;
    }
    updatePlanetBounceLighting(
      _keyLightDirection,
      light.color,
      light.intensity,
      _skyColor,
      skyIntensity,
    );
    state.scene.environmentIntensity = THREE.MathUtils.lerp(0.48, 1.15, daylight);
    if (state.scene.background instanceof THREE.Color) {
      _backgroundColor
        .copy(autumn ? _emberBackgroundNight : _backgroundNight)
        .lerp(autumn ? _emberBackgroundDay : _backgroundDay, daylight)
        .lerp(isRising ? autumn ? _emberBackgroundDawn : _backgroundDawn : autumn ? _emberBackgroundDusk : _backgroundDusk, horizon * 0.84);
      state.scene.background.copy(_backgroundColor);
    }
    if (state.scene.fog instanceof THREE.Fog) {
      _fogColor
        .copy(autumn ? _emberFogNight : _fogNight)
        .lerp(autumn ? _emberFogDay : _fogDay, daylight)
        .lerp(isRising ? autumn ? _emberFogDawn : _fogDawn : autumn ? _emberFogDusk : _fogDusk, horizon * 0.84);
      state.scene.fog.color.copy(_fogColor);
    }

    storeUpdateRef.current += delta;
    if (storeUpdateRef.current >= 0.2) {
      storeUpdateRef.current = 0;
      useTimeStore.getState().setTime({
        phase: classifyTimeOfDay(visualElevation, isRising, config),
        solarElevation: visualElevation,
        orbitProgress: progress,
        isRising,
      });
    }

  });

  if (sharedLights) return null;
  return (
    <>
      <ambientLight ref={ambientRef} color={_ambientNight} intensity={0.4} />
      <hemisphereLight ref={hemisphereRef} />
    </>
  );
}

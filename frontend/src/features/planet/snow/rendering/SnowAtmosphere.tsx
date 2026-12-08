import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TIME_FOG_COLORS } from '@/features/time/constants';
import { WeatherType, type WeatherType as WeatherKind } from '@/features/weather/types';
import { useGroundWeatherStore } from '@/features/weather/useGroundWeatherStore';
import { getEntryPlanetMotion } from '@/scenes/entry/entryPlanetTransitionState';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { createLandingFogState, updateLandingFog } from './landingFog';

interface FogDistance {
  readonly near: number;
  readonly far: number;
}

const FOG_DISTANCE_BY_WEATHER: Record<WeatherKind, FogDistance> = {
  [WeatherType.Clear]: { near: 60, far: 340 },
  [WeatherType.Snow]: { near: 42, far: 265 },
  [WeatherType.HeavySnow]: { near: 24, far: 175 },
  [WeatherType.Blizzard]: { near: 8, far: 95 },
};

const SKY_HAZE_BY_WEATHER: Record<WeatherKind, number> = {
  [WeatherType.Clear]: 0,
  [WeatherType.Snow]: 0.2,
  [WeatherType.HeavySnow]: 0.48,
  [WeatherType.Blizzard]: 0.78,
};

const FOG_TRANSITION_SPEED = 1.8;
const OVERLAP_VISIBILITY_REDUCTION = 0.18;
const OVERLAP_SKY_HAZE_INCREASE = 0.12;
const LANDING_FOG_NEAR = 9;
const LANDING_FOG_FAR = 22;
const LOBBY_FOG_DISTANCE: FogDistance = { near: 3100, far: 9200 };

export function SnowAtmosphere({ lobby = false, landingTransition = false }: {
  lobby?: boolean;
  landingTransition?: boolean;
}) {
  const fogRef = useRef<THREE.Fog>(null);
  // R3F reconstructs objects when constructor args change. Keep the Fog (and
  // Three's cached fog shader node) alive while useFrame blends its distances.
  const [fogArgs] = useState<[THREE.ColorRepresentation, number, number]>(() => [
    TIME_FOG_COLORS.day, lobby ? LOBBY_FOG_DISTANCE.near : 60, lobby ? LOBBY_FOG_DISTANCE.far : 340,
  ]);
  const skyHazeRef = useRef(0);
  const landingFogRef = useRef(createLandingFogState());
  const localWeather = useGroundWeatherStore((state) => state.weather);
  const localIntensity = useGroundWeatherStore((state) => state.intensity);
  const manualWeather = useGroundWeatherStore((state) => state.manualWeather);
  const groundWeather = useGroundWeatherStore((state) => state.groundWeather);
  const effectiveWeather = groundWeather ? localWeather : manualWeather;
  const weatherIntensity = groundWeather ? Math.max(1, localIntensity) : 1;
  const targetDistance = lobby ? LOBBY_FOG_DISTANCE : FOG_DISTANCE_BY_WEATHER[effectiveWeather];
  const visibilityMultiplier = lobby ? 1 : 1 - (weatherIntensity - 1) * OVERLAP_VISIBILITY_REDUCTION;
  const targetSkyHaze = lobby ? 0 : Math.min(
    0.9,
    SKY_HAZE_BY_WEATHER[effectiveWeather]
      + (weatherIntensity - 1) * OVERLAP_SKY_HAZE_INCREASE,
  );

  useFrame(({ scene }, delta) => {
    if (!fogRef.current) return;
    const motion = getEntryPlanetMotion();
    const loading = useLoadingStore.getState();
    const landingFog = updateLandingFog(landingFogRef.current, {
      now: performance.now(),
      motion,
      enabled: landingTransition,
      gameplay: !lobby,
      revealActive: loading.isWorldRevealActive,
      transitionComplete: loading.isTransitionComplete,
    });
    const landingActive = landingTransition && motion.target === 2
      && landingFogRef.current.clearStartedAt === null;
    const fogSpeed = landingActive ? 12 : FOG_TRANSITION_SPEED;
    const baseNear = targetDistance.near * visibilityMultiplier;
    const baseFar = targetDistance.far * visibilityMultiplier;
    const fogFar = baseFar * Math.pow(LANDING_FOG_FAR / baseFar, landingFog);
    fogRef.current.near = THREE.MathUtils.damp(
      fogRef.current.near,
      THREE.MathUtils.lerp(baseNear * (fogFar / baseFar), LANDING_FOG_NEAR, landingFog),
      fogSpeed,
      delta,
    );
    fogRef.current.far = THREE.MathUtils.damp(
      fogRef.current.far,
      fogFar,
      fogSpeed,
      delta,
    );
    skyHazeRef.current = THREE.MathUtils.damp(
      skyHazeRef.current,
      targetSkyHaze,
      FOG_TRANSITION_SPEED,
      delta,
    );
    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(fogRef.current.color, Math.max(skyHazeRef.current, landingFog));
    }
  }, 0.5);

  return (
    <fog
      ref={fogRef}
      attach="fog"
      args={fogArgs}
    />
  );
}

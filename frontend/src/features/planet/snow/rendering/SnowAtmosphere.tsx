import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TIME_FOG_COLORS } from '@/features/time/constants';
import { WeatherType, type WeatherType as WeatherKind } from '@/features/weather/types';
import { useGroundWeatherStore } from '@/features/weather/useGroundWeatherStore';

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

export function SnowAtmosphere() {
  const fogRef = useRef<THREE.Fog>(null);
  const skyHazeRef = useRef(0);
  const localWeather = useGroundWeatherStore((state) => state.weather);
  const localIntensity = useGroundWeatherStore((state) => state.intensity);
  const manualWeather = useGroundWeatherStore((state) => state.manualWeather);
  const groundWeather = useGroundWeatherStore((state) => state.groundWeather);
  const effectiveWeather = groundWeather ? localWeather : manualWeather;
  const weatherIntensity = groundWeather ? Math.max(1, localIntensity) : 1;
  const targetDistance = FOG_DISTANCE_BY_WEATHER[effectiveWeather];
  const visibilityMultiplier = 1 - (weatherIntensity - 1) * OVERLAP_VISIBILITY_REDUCTION;
  const targetSkyHaze = Math.min(
    0.9,
    SKY_HAZE_BY_WEATHER[effectiveWeather]
      + (weatherIntensity - 1) * OVERLAP_SKY_HAZE_INCREASE,
  );

  useFrame(({ scene }, delta) => {
    if (!fogRef.current) return;
    fogRef.current.near = THREE.MathUtils.damp(
      fogRef.current.near,
      targetDistance.near * visibilityMultiplier,
      FOG_TRANSITION_SPEED,
      delta,
    );
    fogRef.current.far = THREE.MathUtils.damp(
      fogRef.current.far,
      targetDistance.far * visibilityMultiplier,
      FOG_TRANSITION_SPEED,
      delta,
    );
    skyHazeRef.current = THREE.MathUtils.damp(
      skyHazeRef.current,
      targetSkyHaze,
      FOG_TRANSITION_SPEED,
      delta,
    );
    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(fogRef.current.color, skyHazeRef.current);
    }
  }, 0.5);

  return (
    <fog
      ref={fogRef}
      attach="fog"
      args={[TIME_FOG_COLORS.day, 60, 340]}
    />
  );
}

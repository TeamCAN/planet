import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WeatherType, type WeatherType as WeatherKind } from './types';
import { useGroundWeatherStore } from './useGroundWeatherStore';
import { windUniforms } from './windUniforms';

const BASE_STRENGTH: Record<WeatherKind, number> = {
  [WeatherType.Clear]: 0.18,
  [WeatherType.Snow]: 0.38,
  [WeatherType.HeavySnow]: 0.9,
  [WeatherType.Blizzard]: 1.75,
};

const BASE_DIRECTION = new THREE.Vector3(1, 0.08, 0.38).normalize();
const targetDirection = new THREE.Vector3();

export default function GlobalWindSystem() {
  const localWeather = useGroundWeatherStore((state) => state.weather);
  const localIntensity = useGroundWeatherStore((state) => state.intensity);
  const manualWeather = useGroundWeatherStore((state) => state.manualWeather);
  const groundWeather = useGroundWeatherStore((state) => state.groundWeather);
  const effectiveWeather = groundWeather ? localWeather : manualWeather;
  const weatherIntensity = groundWeather ? Math.max(1, localIntensity) : 1;
  const elapsedRef = useRef(0);
  const nextClearGustRef = useRef(1.25);
  const clearGustEndRef = useRef(0);

  useFrame((_, delta) => {
    const elapsed = elapsedRef.current + Math.min(delta, 0.1);
    elapsedRef.current = elapsed;

    const broadGust = Math.sin(elapsed * 0.63)
      + Math.sin(elapsed * 1.71 + 1.8) * 0.36;
    const gust = THREE.MathUtils.clamp(broadGust * 0.25 + 0.66, 0.35, 1);
    const intensityMultiplier = 1 + (weatherIntensity - 1) * 0.28;
    const targetStrength = BASE_STRENGTH[effectiveWeather] * intensityMultiplier * gust;

    windUniforms.strength.value = THREE.MathUtils.damp(
      windUniforms.strength.value,
      targetStrength,
      effectiveWeather === WeatherType.Blizzard ? 2.8 : 1.7,
      delta,
    );
    windUniforms.gust.value = THREE.MathUtils.damp(
      windUniforms.gust.value,
      gust,
      2.4,
      delta,
    );

    // Clear weather gets occasional visible gusts. Other weather still drives
    // foliage strongly, but snow particles communicate the wind instead.
    if (effectiveWeather === WeatherType.Clear && elapsed >= nextClearGustRef.current) {
      clearGustEndRef.current = elapsed + 2.4 + Math.random() * 1.8;
      nextClearGustRef.current = clearGustEndRef.current + 3.2 + Math.random() * 4.8;
    }
    const clearGustActive = effectiveWeather === WeatherType.Clear
      && elapsed < clearGustEndRef.current;
    windUniforms.visualStrength.value = THREE.MathUtils.damp(
      windUniforms.visualStrength.value,
      clearGustActive ? THREE.MathUtils.lerp(0.58, 1, gust) : 0,
      clearGustActive ? 3.2 : 2.1,
      delta,
    );

    targetDirection.copy(BASE_DIRECTION);
    targetDirection.y += Math.sin(elapsed * 0.19) * 0.09;
    targetDirection.z += Math.sin(elapsed * 0.13 + 2.4) * 0.14;
    targetDirection.normalize();
    windUniforms.direction.value.lerp(targetDirection, 1 - Math.exp(-delta * 0.45)).normalize();
  });

  useEffect(() => () => {
    windUniforms.direction.value.copy(BASE_DIRECTION);
    windUniforms.strength.value = 0;
    windUniforms.gust.value = 0;
    windUniforms.visualStrength.value = 0;
  }, []);

  return null;
}

import { useEffect, useRef, useState } from 'react';
import { useTimeStore } from '@/features/time';
import { WeatherType, type WeatherType as WeatherKind } from './types';
import { useGroundWeatherStore } from './useGroundWeatherStore';
import './WeatherScreenOverlay.css';

export default function WeatherScreenOverlay() {
  const localWeather = useGroundWeatherStore((state) => state.weather);
  const manualWeather = useGroundWeatherStore((state) => state.manualWeather);
  const groundWeather = useGroundWeatherStore((state) => state.groundWeather);
  const isNight = useTimeStore((state) => state.phase === 'night');
  const effectiveWeather = groundWeather ? localWeather : manualWeather;
  const previousWeatherRef = useRef<WeatherKind>(effectiveWeather);
  const [exitingWeather, setExitingWeather] = useState<WeatherKind | null>(null);
  const [blizzardBlurReady, setBlizzardBlurReady] = useState(false);

  useEffect(() => {
    if (effectiveWeather !== WeatherType.Blizzard) {
      window.setTimeout(() => setBlizzardBlurReady(false), 0);
      return undefined;
    }

    const timeoutId = window.setTimeout(() => setBlizzardBlurReady(true), 650);
    return () => window.clearTimeout(timeoutId);
  }, [effectiveWeather]);

  useEffect(() => {
    const previousWeather = previousWeatherRef.current;
    if (previousWeather === effectiveWeather) return undefined;
    previousWeatherRef.current = effectiveWeather;
    if (previousWeather === WeatherType.Clear) return undefined;

    setExitingWeather(previousWeather);
    const timeoutId = window.setTimeout(() => setExitingWeather(null), 1450);
    return () => window.clearTimeout(timeoutId);
  }, [effectiveWeather]);

  const getStrengthClass = (weather: WeatherKind) => weather === WeatherType.Blizzard
    ? 'weather-screen-overlay--blizzard'
    : weather === WeatherType.HeavySnow
      ? 'weather-screen-overlay--heavy'
      : 'weather-screen-overlay--snow';

  return (
    <>
      <div
        aria-hidden="true"
        className={`weather-screen-overlay ${getStrengthClass(effectiveWeather)}${blizzardBlurReady ? ' weather-screen-overlay--blur-ready' : ''}${isNight ? ' weather-screen-overlay--night' : ''}${effectiveWeather === WeatherType.Clear ? ' weather-screen-overlay--inactive' : ''}`}
      />
      {exitingWeather && (
        <div
          aria-hidden="true"
          className={`weather-screen-overlay ${getStrengthClass(exitingWeather)}${exitingWeather === WeatherType.Blizzard ? ' weather-screen-overlay--blur-ready' : ''}${isNight ? ' weather-screen-overlay--night' : ''} weather-screen-overlay--exiting`}
        />
      )}
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { WeatherType, type WeatherType as WeatherKind } from './types';
import { useGroundWeatherStore } from './useGroundWeatherStore';
import './WeatherScreenOverlay.css';

export default function WeatherScreenOverlay() {
  const localWeather = useGroundWeatherStore((state) => state.weather);
  const manualWeather = useGroundWeatherStore((state) => state.manualWeather);
  const groundWeather = useGroundWeatherStore((state) => state.groundWeather);
  const effectiveWeather = groundWeather ? localWeather : manualWeather;
  const previousWeatherRef = useRef<WeatherKind>(effectiveWeather);
  const [exitingWeather, setExitingWeather] = useState<WeatherKind | null>(null);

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
        className={`weather-screen-overlay ${getStrengthClass(effectiveWeather)}${effectiveWeather === WeatherType.Clear ? ' weather-screen-overlay--inactive' : ''}`}
      />
      {exitingWeather && (
        <div
          aria-hidden="true"
          className={`weather-screen-overlay ${getStrengthClass(exitingWeather)} weather-screen-overlay--exiting`}
        />
      )}
    </>
  );
}

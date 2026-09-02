import { useEffect, useRef } from 'react';
import { button, useControls } from 'leva';
import { WeatherType, type WeatherType as WeatherKind } from '@/features/weather/types';
import { useGroundWeatherStore } from '@/features/weather/useGroundWeatherStore';

const WEATHER_OPTIONS: Record<string, WeatherKind> = {
  '맑은 날': WeatherType.Clear,
  '눈이 오는 날': WeatherType.Snow,
  '눈이 세게 오는 날': WeatherType.HeavySnow,
  '눈폭풍이 세게 치는 날': WeatherType.Blizzard,
};

const REGION_WEATHER_OPTIONS: Record<string, WeatherKind> = {
  '눈이 오는 날': WeatherType.Snow,
  '눈이 세게 오는 날': WeatherType.HeavySnow,
  '눈폭풍이 세게 치는 날': WeatherType.Blizzard,
};

export function useWeatherLeva() {
  const { weather, groundWeather, showWeatherAreas } = useControls('Weather', {
    weather: {
      value: WeatherType.Clear as WeatherKind,
      options: WEATHER_OPTIONS,
      label: '수동 날씨',
    },
    groundWeather: {
      value: true,
      label: '지면 날씨 적용',
    },
    showWeatherAreas: {
      value: true,
      label: '눈 날씨 영역 표시',
    },
  }, { collapsed: true });

  useEffect(() => {
    useGroundWeatherStore.getState().setControls(
      weather as WeatherKind,
      groundWeather,
      showWeatherAreas,
    );
  }, [weather, groundWeather, showWeatherAreas]);

  const { regionWeather, regionRadius } = useControls('Weather Region Test', {
    regionWeather: {
      value: WeatherType.Snow as WeatherKind,
      options: REGION_WEATHER_OPTIONS,
      label: '영역 날씨',
    },
    regionRadius: {
      value: 120,
      min: 30,
      max: 300,
      step: 5,
      label: '영역 반경',
    },
  }, { collapsed: true });

  // Leva keeps button callbacks from the control schema. Reading the values
  // directly from that callback can therefore capture the initial selection.
  // Refs ensure every click uses the latest dropdown and radius values.
  const regionWeatherRef = useRef<WeatherKind>(regionWeather as WeatherKind);
  const regionRadiusRef = useRef(regionRadius);
  regionWeatherRef.current = regionWeather as WeatherKind;
  regionRadiusRef.current = regionRadius;

  useControls('Weather Region Test', {
    '플레이어 위치에 생성': button(() => {
      useGroundWeatherStore.getState().addTestRegion(
        regionWeatherRef.current,
        regionRadiusRef.current,
      );
    }),
    '테스트 영역 전체 삭제': button(() => {
      useGroundWeatherStore.getState().clearTestRegions();
    }),
  }, { collapsed: true });
}

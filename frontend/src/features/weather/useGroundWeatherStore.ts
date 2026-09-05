import { create } from 'zustand';
import { WeatherType, type WeatherType as WeatherKind } from './types';
import type { GroundWeatherRegion } from './groundWeatherConfig';

let nextTestRegionId = 10000;

interface GroundWeatherState {
  weather: WeatherKind;
  intensity: number;
  regionCount: number;
  manualWeather: WeatherKind;
  groundWeather: boolean;
  showWeatherAreas: boolean;
  observerDirection: readonly [number, number, number] | null;
  testRegions: GroundWeatherRegion[];
  setWeather: (weather: WeatherKind, intensity: number, regionCount: number) => void;
  setControls: (manualWeather: WeatherKind, groundWeather: boolean, showWeatherAreas: boolean) => void;
  setObserverDirection: (direction: readonly [number, number, number]) => void;
  addTestRegion: (weather: WeatherKind, radius: number) => void;
  clearTestRegions: () => void;
}

export const useGroundWeatherStore = create<GroundWeatherState>((set) => ({
  weather: WeatherType.Clear,
  intensity: 0,
  regionCount: 0,
  manualWeather: WeatherType.Clear,
  groundWeather: true,
  showWeatherAreas: true,
  observerDirection: null,
  testRegions: [],
  setWeather: (weather, intensity, regionCount) => set((state) => (
    state.weather === weather
      && state.intensity === intensity
      && state.regionCount === regionCount
      ? state
      : { weather, intensity, regionCount }
  )),
  setControls: (manualWeather, groundWeather, showWeatherAreas) => set({
    manualWeather,
    groundWeather,
    showWeatherAreas,
  }),
  setObserverDirection: (observerDirection) => set({ observerDirection }),
  addTestRegion: (weather, radius) => set((state) => {
    if (!state.observerDirection) return state;
    const region: GroundWeatherRegion = {
      id: nextTestRegionId,
      direction: [...state.observerDirection] as [number, number, number],
      radius,
      weather,
    };
    nextTestRegionId += 1;
    return { testRegions: [...state.testRegions, region] };
  }),
  clearTestRegions: () => set({ testRegions: [] }),
}));

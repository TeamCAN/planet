import * as THREE from 'three';
import { planetSettings } from '@/features/planet/constants';
import { WeatherType, type WeatherType as WeatherKind } from './types';

export interface GroundWeatherRegion {
  readonly id: number;
  readonly direction: readonly [number, number, number];
  readonly radius: number;
  readonly weather: WeatherKind;
}

const REGION_WEATHERS: WeatherKind[] = [
  WeatherType.Snow,
  WeatherType.HeavySnow,
  WeatherType.Snow,
  WeatherType.Blizzard,
  WeatherType.HeavySnow,
  WeatherType.Snow,
  WeatherType.Blizzard,
  WeatherType.HeavySnow,
  WeatherType.Snow,
  WeatherType.Snow,
  WeatherType.HeavySnow,
  WeatherType.Blizzard,
];

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = Math.imul(value ^ (value >>> 15), 1 | value);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createGroundWeatherRegions(): GroundWeatherRegion[] {
  const random = seededRandom(0x7a31c4e9);
  const regions: GroundWeatherRegion[] = [];
  const candidate = new THREE.Vector3();
  const existingDirection = new THREE.Vector3();

  REGION_WEATHERS.forEach((weather, id) => {
    const radius = 135 + random() * 55;
    if (id === 0) {
      candidate.set(0, 1, 0);
    } else {
      let bestClearance = -Infinity;
      const bestCandidate = new THREE.Vector3();
      for (let attempt = 0; attempt < 48; attempt += 1) {
      const y = random() * 2 - 1;
      const angle = random() * Math.PI * 2;
      const horizontal = Math.sqrt(1 - y * y);
      candidate.set(Math.cos(angle) * horizontal, y, Math.sin(angle) * horizontal);

        let minimumClearance = Infinity;
        for (const existing of regions) {
          existingDirection.fromArray(existing.direction);
          const centerDistance = Math.acos(THREE.MathUtils.clamp(
            candidate.dot(existingDirection),
            -1,
            1,
          )) * planetSettings.radius;
          const allowedCenterDistance = (radius + existing.radius) * 0.82;
          minimumClearance = Math.min(
            minimumClearance,
            centerDistance - allowedCenterDistance,
          );
        }
        if (minimumClearance > bestClearance) {
          bestClearance = minimumClearance;
          bestCandidate.copy(candidate);
        }
        if (minimumClearance >= 0) break;
      }
      candidate.copy(bestCandidate);
    }

    regions.push({
      id,
      direction: candidate.toArray() as [number, number, number],
      radius,
      weather,
    });
  });

  return regions;
}

export const GROUND_WEATHER_REGIONS = createGroundWeatherRegions();

const observerDirection = new THREE.Vector3();
const regionDirection = new THREE.Vector3();

export interface GroundWeatherSample {
  readonly weather: WeatherKind;
  readonly intensity: number;
  readonly regionCount: number;
}

const WEATHER_SEVERITY: Record<WeatherKind, number> = {
  [WeatherType.Clear]: 0,
  [WeatherType.Snow]: 1,
  [WeatherType.HeavySnow]: 2,
  [WeatherType.Blizzard]: 3,
};

export function getGroundWeatherAt(
  position: THREE.Vector3,
  regions: readonly GroundWeatherRegion[] = GROUND_WEATHER_REGIONS,
): GroundWeatherSample {
  const observerRadius = position.length();
  if (observerRadius < 0.001) {
    return { weather: WeatherType.Clear, intensity: 0, regionCount: 0 };
  }
  observerDirection.copy(position).multiplyScalar(1 / observerRadius);

  let selectedWeather: WeatherKind = WeatherType.Clear;
  let strongestSeverity = 0;
  let totalSeverity = 0;
  let regionCount = 0;
  for (const region of regions) {
    regionDirection.fromArray(region.direction);
    const angle = Math.acos(THREE.MathUtils.clamp(observerDirection.dot(regionDirection), -1, 1));
    const surfaceDistance = angle * planetSettings.radius;
    if (surfaceDistance <= region.radius) {
      const severity = WEATHER_SEVERITY[region.weather];
      totalSeverity += severity;
      regionCount += 1;
      if (severity > strongestSeverity) {
        strongestSeverity = severity;
        selectedWeather = region.weather;
      }
    }
  }

  return {
    weather: selectedWeather,
    intensity: strongestSeverity === 0
      ? 0
      : THREE.MathUtils.clamp(totalSeverity / strongestSeverity, 1, 2),
    regionCount,
  };
}

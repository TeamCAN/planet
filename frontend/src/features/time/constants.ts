import type { TimeSystemConfig } from "./types";
import { snowGlobePalette } from "@/features/graphic/visualPalette";

export const DEFAULT_TIME_CONFIG: TimeSystemConfig = {
  dayDuration: 240,
  orbitRadius: 5000,
  orbitAxis: [0, 0, 1],
  initialAngle: -Math.PI / 2,
  moonOrbitAxis: [0.087, 0, 0.996],
  moonInitialAngle: Math.PI / 2,
  dawnStartAngle: -8,
  dayStartAngle: 12,
};

export const TIME_LIGHT_COLORS = {
  night: snowGlobePalette.timeLighting.sunNight,
  horizon: snowGlobePalette.timeLighting.sunHorizon,
  day: snowGlobePalette.timeLighting.sunDay,
  moon: snowGlobePalette.timeLighting.moon,
  ambientNight: snowGlobePalette.timeLighting.ambientNight,
  skyNight: snowGlobePalette.timeLighting.skyNight,
  skyDawn: snowGlobePalette.timeLighting.skyDawn,
  skyDusk: snowGlobePalette.timeLighting.skyDusk,
  skyDay: snowGlobePalette.timeLighting.skyDay,
  groundNight: snowGlobePalette.timeLighting.groundNight,
  groundHorizon: snowGlobePalette.timeLighting.groundHorizon,
  groundDay: snowGlobePalette.timeLighting.groundDay,
  backgroundNight: snowGlobePalette.timeLighting.backgroundNight,
  backgroundDawn: snowGlobePalette.timeLighting.backgroundDawn,
  backgroundDusk: snowGlobePalette.timeLighting.backgroundDusk,
  backgroundDay: snowGlobePalette.timeLighting.backgroundDay,
} as const;

export const TIME_FOG_COLORS = {
  night: snowGlobePalette.timeLighting.fogNight,
  dawn: snowGlobePalette.timeLighting.fogDawn,
  day: snowGlobePalette.timeLighting.fogDay,
  dusk: snowGlobePalette.timeLighting.fogDusk,
} as const;

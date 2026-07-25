import type { TimeSystemConfig } from "./types";

export const DEFAULT_TIME_CONFIG: TimeSystemConfig = {
  dayDuration: 240,
  orbitRadius: 5000,
  orbitAxis: [0, 0, 1],
  initialAngle: -Math.PI / 2,
  dawnStartAngle: -9,
  dayStartAngle: 15,
};

export const TIME_LIGHT_COLORS = {
  night: "#91a9e8",
  horizon: "#ff9b61",
  day: "#fffaf0",
  skyNight: "#30446f",
  skyDawn: "#a66f83",
  skyDay: "#c7ddf3",
  groundNight: "#17213b",
  groundDay: "#7181a2",
  backgroundNight: "#121a33",
  backgroundDawn: "#9a7184",
  backgroundDay: "#7fb5de",
} as const;

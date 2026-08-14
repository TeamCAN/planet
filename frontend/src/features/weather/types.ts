export const WeatherType = {
  Clear: 'clear',
  Snow: 'snow',
  HeavySnow: 'heavy-snow',
  Blizzard: 'blizzard',
} as const;

export type WeatherType = (typeof WeatherType)[keyof typeof WeatherType];


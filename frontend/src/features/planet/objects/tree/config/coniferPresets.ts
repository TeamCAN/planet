export interface ConiferPreset {
  readonly key: string;
  readonly weight: number;
  readonly seed: number;
  readonly scale: number;
}

export const CONIFER_PRESETS = [
  {
    key: 'conifer-layered',
    weight: 6,
    seed: 0x85ebca6b,
    scale: 0.105,
  },
] as const satisfies readonly ConiferPreset[];

export function findConiferPreset(key: string | undefined) {
  return CONIFER_PRESETS.find((preset) => preset.key === key);
}

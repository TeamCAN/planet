import { TREE_WOOD_COLORS } from './treePalette';

export type DeadwoodKind = 'stump' | 'broken';

export interface DeadwoodPreset {
  readonly key: string;
  readonly kind: DeadwoodKind;
  readonly weight: number;
  readonly seed: number;
  readonly scale: number;
  readonly color: string;
}

export const DEADWOOD_PRESETS = [
  {
    key: 'deadwood-stump',
    kind: 'stump',
    weight: 1,
    seed: 0xd3a2646c,
    scale: 0.12,
    color: TREE_WOOD_COLORS.fallenLog,
  },
  {
    key: 'deadwood-broken',
    kind: 'broken',
    weight: 1,
    seed: 0xfd7046c5,
    scale: 0.11,
    color: TREE_WOOD_COLORS.brokenTrunk,
  },
] as const satisfies readonly DeadwoodPreset[];

export function findDeadwoodPreset(key: string | undefined) {
  return DEADWOOD_PRESETS.find((preset) => preset.key === key);
}

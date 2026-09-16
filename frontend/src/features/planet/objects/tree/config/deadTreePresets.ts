export interface DeadTreePreset {
  readonly key: string;
  readonly weight: number;
  readonly seed: number;
  readonly scale: number;
}

export const DEAD_TREE_PRESETS = [
  {
    key: 'dead-tree-forked',
    weight: 2,
    seed: 0x165667b1,
    scale: 0.105,
  },
] as const satisfies readonly DeadTreePreset[];

export function findDeadTreePreset(key: string | undefined) {
  return DEAD_TREE_PRESETS.find((preset) => preset.key === key);
}

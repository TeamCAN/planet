export const HAT_PRESETS = ['none', 'cap', 'crown'] as const;
export const EYE_PRESETS = ['classic', 'round', 'sleepy'] as const;

export type CharacterAppearance = {
  height: number;
  hat: typeof HAT_PRESETS[number];
  eyes: typeof EYE_PRESETS[number];
};

export const DEFAULT_APPEARANCE: CharacterAppearance = { height: 1, hat: 'none', eyes: 'classic' };

export function normalizeAppearance(value?: Partial<CharacterAppearance> | null): CharacterAppearance {
  return {
    height: typeof value?.height === 'number' && Number.isFinite(value.height)
      ? Math.min(1.2, Math.max(0.8, value.height)) : 1,
    hat: HAT_PRESETS.includes(value?.hat as CharacterAppearance['hat']) ? value!.hat! : 'none',
    eyes: EYE_PRESETS.includes(value?.eyes as CharacterAppearance['eyes']) ? value!.eyes! : 'classic',
  };
}

// Preserve volume while stretching vertically; gameplay colliders remain unchanged.
export function appearanceScale(height: number): [number, number, number] {
  const y = normalizeAppearance({ height }).height;
  const xz = 1 / Math.sqrt(y);
  return [xz, y, xz];
}

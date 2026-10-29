export const HAT_PRESETS = ['none', 'cap', 'crown', 'beanie', 'topHat', 'beret', 'wizard', 'party', 'headphones', 'halo', 'viking'] as const;
export const EYE_PRESETS = ['classic', 'round', 'sleepy', 'happy', 'angry', 'diamond', 'star', 'wink', 'heart', 'robot'] as const;

export const HAT_LABELS: Record<typeof HAT_PRESETS[number], string> = {
  none: '없음', cap: '캡 모자', crown: '왕관', beanie: '비니', topHat: '실크해트', beret: '베레모',
  wizard: '마법사 모자', party: '파티 모자', headphones: '헤드폰', halo: '천사 링', viking: '바이킹 투구',
};
export const EYE_LABELS: Record<typeof EYE_PRESETS[number], string> = {
  classic: '기본', round: '동그란 눈', sleepy: '졸린 눈', happy: '웃는 눈', angry: '씩씩한 눈',
  diamond: '다이아 눈', star: '별 눈', wink: '윙크', heart: '하트 눈', robot: '로봇 눈',
};

export function cyclePreset<T extends string>(presets: readonly T[], current: T, direction: -1 | 1): T {
  return presets[(presets.indexOf(current) + direction + presets.length) % presets.length];
}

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

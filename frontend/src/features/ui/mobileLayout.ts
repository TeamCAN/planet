export const MOBILE_CONTROL_IDS = ['stick', 'jump', 'boost', 'prone', 'switch', 'reload', 'aim', 'fire'] as const;
export type MobileControlId = typeof MOBILE_CONTROL_IDS[number];
export type MobileControlPosition = { x: number; y: number };
export type MobileLayout = Record<MobileControlId, MobileControlPosition>;
export const SNOW_CONTROL_IDS = ['stick', 'jump', 'boost', 'prone'] as const;
export const EMBER_CONTROL_IDS = MOBILE_CONTROL_IDS;
export type MobileProfileId = 'snow' | 'ember';
export type MobileLayouts = { snow: Pick<MobileLayout, typeof SNOW_CONTROL_IDS[number]>; ember: MobileLayout };

export function mobileProfileForScene(scene: string): MobileProfileId | null {
  if (scene === 'PLANET' || scene === 'GAME') return 'snow';
  if (scene === 'EMBER_PLANET') return 'ember';
  return null;
}

// Coordinates are fractions of the usable screen. The same layout scales with viewport size.
export const DEFAULT_MOBILE_LAYOUT: MobileLayout = {
  stick: { x: .16, y: .79 },
  jump: { x: .86, y: .58 },
  boost: { x: .72, y: .71 },
  prone: { x: .86, y: .71 },
  switch: { x: .72, y: .58 },
  reload: { x: .58, y: .71 },
  aim: { x: .72, y: .84 },
  fire: { x: .86, y: .84 },
};
export const DEFAULT_MOBILE_LAYOUTS: MobileLayouts = {
  snow: {
    stick: DEFAULT_MOBILE_LAYOUT.stick,
    jump: DEFAULT_MOBILE_LAYOUT.jump,
    boost: DEFAULT_MOBILE_LAYOUT.boost,
    prone: DEFAULT_MOBILE_LAYOUT.prone,
  },
  ember: DEFAULT_MOBILE_LAYOUT,
};

export function mobileControlStyle(position: MobileControlPosition) {
  return {
    left: `clamp(calc(var(--control-radius) + env(safe-area-inset-left)), ${position.x * 100}%, calc(100% - var(--control-radius) - env(safe-area-inset-right)))`,
    top: `clamp(calc(var(--control-radius) + env(safe-area-inset-top)), ${position.y * 100}%, calc(100% - var(--control-radius) - env(safe-area-inset-bottom)))`,
  };
}

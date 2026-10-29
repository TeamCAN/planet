export const SNOW_CONTROL_IDS = ['stick', 'jump', 'boost', 'prone'] as const;
// Ember follows the mobile battle-royale layout: stick + sprint lock on the left, a large fire
// button with aim/jump/prone around it on the right, and weapon slots + reload at the bottom center.
export const EMBER_CONTROL_IDS = ['stick', 'sprint', 'fireLeft', 'fire', 'aim', 'jump', 'prone', 'reload', 'weapons', 'blink', 'shield'] as const;
export type SnowControlId = typeof SNOW_CONTROL_IDS[number];
export type EmberControlId = typeof EMBER_CONTROL_IDS[number];
export type MobileControlId = SnowControlId | EmberControlId;
export type MobileControlPosition = { x: number; y: number };
export type MobileProfileId = 'snow' | 'ember';
export type MobileLayouts = {
  snow: Record<SnowControlId, MobileControlPosition>;
  ember: Record<EmberControlId, MobileControlPosition>;
};

export function mobileProfileForScene(scene: string): MobileProfileId | null {
  if (scene === 'PLANET' || scene === 'GAME') return 'snow';
  if (scene === 'EMBER_PLANET') return 'ember';
  return null;
}

// Coordinates are fractions of the usable screen. The same layout scales with viewport size.
export const DEFAULT_MOBILE_LAYOUTS: MobileLayouts = {
  snow: {
    stick: { x: .16, y: .79 },
    jump: { x: .86, y: .58 },
    boost: { x: .72, y: .71 },
    prone: { x: .86, y: .71 },
  },
  ember: {
    stick: { x: .16, y: .75 },
    sprint: { x: .16, y: .5 },
    fireLeft: { x: .07, y: .5 },
    fire: { x: .85, y: .75 },
    aim: { x: .95, y: .52 },
    jump: { x: .95, y: .7 },
    prone: { x: .94, y: .91 },
    reload: { x: .72, y: .92 },
    weapons: { x: .5, y: .92 },
    blink: { x: .73, y: .52 },
    shield: { x: .83, y: .4 },
  },
};

export function upgradeEmberSkills(layout: unknown): unknown {
  if (!layout || typeof layout !== 'object') return layout;
  const keys = Object.keys(layout);
  const previous = EMBER_CONTROL_IDS.filter(id => id !== 'blink' && id !== 'shield');
  if (keys.length === previous.length && previous.every(id => keys.includes(id))) {
    return { ...layout, blink: { ...DEFAULT_MOBILE_LAYOUTS.ember.blink }, shield: { ...DEFAULT_MOBILE_LAYOUTS.ember.shield } };
  }
  return layout;
}

export function isCurrentEmberLayout(layout: unknown) {
  if (!layout || typeof layout !== 'object') return false;
  const keys = Object.keys(layout);
  return keys.length === EMBER_CONTROL_IDS.length && EMBER_CONTROL_IDS.every(id => keys.includes(id));
}

// Size tier per control. Each tier sets its own --control-radius(-x/-y) in CSS so edge clamping stays exact.
export const MOBILE_CONTROL_SIZE: Record<MobileControlId, 'stick' | 'xl' | 'md' | 'sm' | 'bar'> = {
  stick: 'stick', fire: 'xl', fireLeft: 'md', aim: 'md', jump: 'md', boost: 'md',
  blink: 'sm', shield: 'sm', sprint: 'sm', prone: 'sm', reload: 'sm', weapons: 'bar',
};

export function mobileControlStyle(position: MobileControlPosition) {
  return {
    left: `clamp(calc(var(--control-radius-x, var(--control-radius)) + env(safe-area-inset-left)), ${position.x * 100}%, calc(100% - var(--control-radius-x, var(--control-radius)) - env(safe-area-inset-right)))`,
    top: `clamp(calc(var(--control-radius-y, var(--control-radius)) + env(safe-area-inset-top)), ${position.y * 100}%, calc(100% - var(--control-radius-y, var(--control-radius)) - env(safe-area-inset-bottom)))`,
  };
}

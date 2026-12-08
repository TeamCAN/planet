import { GRAPHICS_SNAPSHOTS } from '@/features/graphic/settings/snapshots';
import { defaultGraphicsPreset } from '@/features/graphic/settings/defaultGraphicsPreset';
import type { HudSettings, RearViewSettings, UserSettingsV2 } from './types';
import { DEFAULT_MOBILE_LAYOUTS } from '@/features/ui/mobileLayout';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

export const createDefaultRearViewSettings = (): RearViewSettings => ({
  enabled: true, position: 'top-center', size: typeof navigator !== 'undefined' && typeof window !== 'undefined' && isMobileBrowser() ? 'tiny' : 'medium', horizontalOffset: 0, topMargin: 0.03,
});
export const createDefaultHudSettings = (): HudSettings => ({ rearView: createDefaultRearViewSettings() });

export const createDefaultSettings = (): UserSettingsV2 => {
  const preset = defaultGraphicsPreset();
  return {
    schemaVersion: 2, revision: 0, updatedAt: 0,
    graphics: { preset, values: structuredClone(GRAPHICS_SNAPSHOTS[preset].values) },
    audio: { masterVolume: 0, sfxVolume: 1, musicVolume: 0.5 },
    controls: { mouseSensitivity: 0.002, invertY: false, mobileLayout: structuredClone(DEFAULT_MOBILE_LAYOUTS) },
    hud: createDefaultHudSettings(),
  };
};

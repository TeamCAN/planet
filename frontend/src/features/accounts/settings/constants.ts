import { GRAPHICS_SNAPSHOTS } from '@/features/graphic/settings/snapshots';
import type { HudSettings, RearViewSettings, UserSettingsV2 } from './types';
import { DEFAULT_MOBILE_LAYOUTS } from '@/features/ui/mobileLayout';

export const createDefaultRearViewSettings = (): RearViewSettings => ({
  enabled: true, position: 'top-center', size: 'medium', horizontalOffset: 0, topMargin: 0.03,
});
export const createDefaultHudSettings = (): HudSettings => ({ rearView: createDefaultRearViewSettings() });

export const createDefaultSettings = (): UserSettingsV2 => ({
  schemaVersion: 2, revision: 0, updatedAt: 0,
  graphics: { preset: 'high', values: structuredClone(GRAPHICS_SNAPSHOTS.high.values) },
  audio: { masterVolume: 0, sfxVolume: 1, musicVolume: 0.5 },
  controls: { mouseSensitivity: 0.002, invertY: false, mobileLayout: structuredClone(DEFAULT_MOBILE_LAYOUTS) },
  hud: createDefaultHudSettings(),
});

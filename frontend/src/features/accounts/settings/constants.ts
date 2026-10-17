import { GRAPHICS_SNAPSHOTS } from '@/features/graphic/settings/snapshots';
import type { UserSettingsV2 } from './types';
import { DEFAULT_MOBILE_LAYOUTS } from '@/features/ui/mobileLayout';

export const createDefaultSettings = (): UserSettingsV2 => ({
  schemaVersion: 2, revision: 0, updatedAt: 0,
  graphics: { preset: 'high', values: structuredClone(GRAPHICS_SNAPSHOTS.high.values) },
  audio: { masterVolume: 0, sfxVolume: 1, musicVolume: 0.5 },
  controls: { mouseSensitivity: 0.002, invertY: false, mobileLayout: structuredClone(DEFAULT_MOBILE_LAYOUTS) },
});

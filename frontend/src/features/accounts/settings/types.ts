import type { GraphicsPresetId, GraphicsValues } from '@/features/graphic/settings/types';
import type { MobileLayouts } from '@/features/ui/mobileLayout';

export interface GraphicsPreferences { preset: GraphicsPresetId; values: GraphicsValues }
export interface ControlSettings { mouseSensitivity: number; invertY: boolean; mobileLayout: MobileLayouts }
export interface AudioSettings { masterVolume: number; sfxVolume: number; musicVolume: number }
export interface UserSettingsV2 {
  schemaVersion: 2;
  revision: number;
  updatedAt: number;
  graphics: GraphicsPreferences;
  audio: AudioSettings;
  controls: ControlSettings;
}
export type UserSettings = UserSettingsV2;
export interface SettingsChanges {
  graphics?: GraphicsPreferences;
  audio?: Partial<AudioSettings>;
  controls?: Partial<ControlSettings>;
}
export interface UpdateSettingsRequest { schemaVersion: 2; expectedRevision: number; changes: SettingsChanges }

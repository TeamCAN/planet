import { GRAPHICS_PRESET_IDS } from './snapshots';
import { defaultGraphicsPreset } from './defaultGraphicsPreset';
import type { GraphicsPresetId } from './types';

const STORAGE_KEY = 'planet.graphics.preset.v1';
type PresetStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function loadGraphicsPreset(storage: PresetStorage): GraphicsPresetId {
  try {
    const preset = storage.getItem(STORAGE_KEY);
    return GRAPHICS_PRESET_IDS.includes(preset as GraphicsPresetId)
      ? preset as GraphicsPresetId
      : defaultGraphicsPreset();
  } catch {
    return defaultGraphicsPreset();
  }
}
export function saveGraphicsPreset(storage: PresetStorage, preset: GraphicsPresetId): void {
  try {
    storage.setItem(STORAGE_KEY, preset);
  } catch {
    // Storage can be unavailable in private browsing or when the quota is exhausted.
  }
}

import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import type { GraphicsPresetId } from './types';

export function defaultGraphicsPreset(): GraphicsPresetId {
  return typeof navigator !== 'undefined' && typeof window !== 'undefined' && isMobileBrowser()
    ? 'low'
    : 'high';
}

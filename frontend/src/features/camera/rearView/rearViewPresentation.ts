import { REAR_HIT_FLASH_MS } from '@/features/player/damage/useDamageFeedbackStore';
import type { RearViewSettings } from '@/features/accounts/settings/types';
import type { RearViewInsets } from './rearViewLayout';

export interface RearViewPresentation {
  aimBlend: number;
  rearHitUntil: number;
  settings?: RearViewSettings;
  insets?: RearViewInsets;
}

export function getRearViewPresentation(aimBlend: number, rearHitUntil: number, now: number) {
  const blend = Math.max(0, Math.min(1, aimBlend));
  return {
    scale: 1 - blend * 0.2,
    opacity: 1 - blend * 0.35,
    flash: Math.max(0, Math.min(1, (rearHitUntil - now) / REAR_HIT_FLASH_MS)),
  };
}

import { REAR_HIT_FLASH_MS } from '@/features/player/damage/useDamageFeedbackStore';

export interface RearViewPresentation {
  aimBlend: number;
  rearHitUntil: number;
}

export function getRearViewPresentation(aimBlend: number, rearHitUntil: number, now: number) {
  const blend = Math.max(0, Math.min(1, aimBlend));
  return {
    scale: 1 - blend * 0.2,
    opacity: 1 - blend * 0.35,
    flash: Math.max(0, Math.min(1, (rearHitUntil - now) / REAR_HIT_FLASH_MS)),
  };
}

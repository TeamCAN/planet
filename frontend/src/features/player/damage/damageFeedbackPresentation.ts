import { DAMAGE_FEEDBACK_DURATION_MS, type DamageFeedback } from './useDamageFeedbackStore';

/** Directional hits hold for 500ms then fade; non-directional damage is a brief edge flash. */
export function getDamageFeedbackOpacity(hit: DamageFeedback, now: number): number {
  const age = Math.max(0, now - hit.createdAt);
  const duration = hit.direction ? DAMAGE_FEEDBACK_DURATION_MS : 300;
  const fadeStart = hit.direction ? duration - 300 : 0;
  return Math.max(0, Math.min(1, (duration - age) / (duration - fadeStart)));
}

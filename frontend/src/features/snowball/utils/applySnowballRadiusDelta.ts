import type { Snowball } from '@/core/traits/SnowballRef';
import { snowballSettings } from '@/features/snowball/constants';
import { calculateSnowballScoreValue } from '@/features/snowball/score';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';

/**
 * 눈덩이 반지름을 즉시 변경
 * dev의 점수 기반 모델에 맞춰 목표 반지름을 점수로 환산해 ECS와 HUD를 동시 갱신
 */
export function applySnowballRadiusDelta(snowball: Snowball, deltaRadius: number): number {
  const nextRadius = Math.max(snowballSettings.initialRadius, snowball.radius + deltaRadius);
  if (nextRadius === snowball.radius) return snowball.radius;

  const nextScore = calculateSnowballScoreValue(nextRadius);
  snowball.setScore(nextScore);
  useSnowballStore.getState().setScore(nextScore);
  return nextRadius;
}

import type { Snowball } from '@/core/traits/SnowballRef';
import { snowballSettings } from '@/features/snowball/constants';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';

/**
 * 눈덩이 반지름을 즉시 변경한다.
 *
 * 성장 시스템은 `radius = initialRadius + rollingTime * growthFactor`를 불변식으로 쓰고
 * (updateSnowballSystem), 충돌 데미지 경로도 반지름을 깎은 뒤 rollingTime을 역산해 둘을 맞춘다.
 * 외부에서 반지름만 건드리면 다음 굴림에 값이 되돌아가므로 반드시 둘을 함께 갱신해야 한다.
 *
 * 상한은 두지 않는다(maxRadius는 UI/패널티 진행도 기준값일 뿐이다).
 */
export function applySnowballRadiusDelta(snowball: Snowball, deltaRadius: number): number {
  const nextRadius = Math.max(snowballSettings.initialRadius, snowball.radius + deltaRadius);
  if (nextRadius === snowball.radius) return snowball.radius;

  snowball.radius = nextRadius;
  snowball.rollingTime = Math.max(
    0,
    (nextRadius - snowballSettings.initialRadius) / snowballSettings.growthFactor,
  );
  useSnowballStore.getState().setRadius(nextRadius);
  return nextRadius;
}
